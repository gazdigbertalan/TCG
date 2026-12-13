/**
 * Background worker:
 *  - catalog: daily set sync, rolling card enrichment (rarity, variants, raw prices)
 *  - fx: ECB rates
 *  - alerts: scan watched + valuable cards, fire watch alerts and hot deals, send pushes
 *
 * With Redis (REDIS_URL) jobs run through BullMQ (safe with several workers).
 * Without Redis the worker schedules the same jobs in-process — fine for one machine.
 */
import { TcgdexCatalogSource } from '@tcg/connectors';
import { createDb } from '@tcg/db';
import { callsLast24h, cleanup, embedMissingCards, importEmbeddings, listingsConfigFromEnv, syncFxRates, syncProducts } from '@tcg/services';
import { existsSync, readFileSync } from 'node:fs';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { env, log } from './env.js';
import { alertsJob } from './jobs/alerts.js';
import { enrichCards, syncSets } from './jobs/catalog.js';
import { fillMissingImages } from './jobs/images.js';
import { fixSharedCardmarket } from './jobs/cardmarket.js';

const { db, pool } = createDb(env.databaseUrl);
const catalogSource = new TcgdexCatalogSource({ lang: env.tcgdexLang });
const listingsCfg = listingsConfigFromEnv();
if (listingsCfg.source.id === 'ebay-demo') log.warn('no eBay keys: alerts run on DEMO listings');

const jobs: Record<string, () => Promise<unknown>> = {
  // new sets bring new sealed products
  'sync-sets': async () => ({ ...(await syncSets(db, catalogSource, log)), newProducts: await syncProducts(db) }),
  enrich: () => enrichCards(db, catalogSource, log, { limit: env.enrichBatch }),
  fx: () => syncFxRates(db).then((fx) => ({ date: fx.date, currencies: Object.keys(fx.rates).length })),
  alerts: async () => ({ ...(await alertsJob(db, listingsCfg, log)), ebayCallsLast24h: await callsLast24h(db, 'ebay') }),
  // old listings, eBay payloads, fetch and usage records
  cleanup: () => cleanup(db),
  // pictures for cards TCGdex has none for
  images: () => fillMissingImages(db, log),
  cardmarket: () => fixSharedCardmarket(db, log),
  // image fingerprints for the camera scanner: a batch per run until every card has one, then only new cards
  // both picture models (the multi-card scan uses both); after the shipped file only new cards are left to do
  embed: async () => (env.embedBatch > 0
    ? { b32: await embedMissingCards(db, { limit: env.embedBatch, log, model: 'b32' }), b16: b16Loaded ? await embedMissingCards(db, { limit: env.embedBatch, log, model: 'b16' }) : 'waiting for the file import' }
    : { off: true }),
};

async function redisAvailable(url: string): Promise<boolean> {
  if (!url) return false;
  const probe = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 0, retryStrategy: () => null, connectTimeout: 2000 });
  probe.on('error', () => {});
  try {
    await probe.connect();
    await probe.ping();
    return true;
  } catch {
    return false;
  } finally {
    probe.disconnect();
  }
}

// sealed products derive from the stored sets: cheap, so on every start
log.info({ newProducts: await syncProducts(db) }, 'sealed products synced');

// catalog embeddings of the finer picture model, computed elsewhere and shipped with the code: loaded once
// (a few seconds), so this server never has to compute ~20 000 of them; only new cards are embedded here later
const b16File = new URL('../../../data/clip-b16.bin.gz', import.meta.url);
// in the background: the first load inserts ~20 000 rows and must not hold up the scheduler; the embed job
// leaves the B/16 model alone until it is done (else it would start computing what the file holds)
let b16Loaded = !existsSync(b16File);
if (!b16Loaded) {
  void importEmbeddings(db, 'b16', readFileSync(b16File), log)
    .catch((err) => log.warn({ err: String(err) }, 'b16 embedding import failed'))
    .finally(() => { b16Loaded = true; });
}

const closers: (() => Promise<unknown>)[] = [];

if (await redisAvailable(env.redisUrl)) {
  const connection = new Redis(env.redisUrl, { maxRetriesPerRequest: null });
  const queue = new Queue('catalog', { connection });
  // Idempotent schedulers: re-running the worker updates, never duplicates.
  await queue.upsertJobScheduler('catalog-sync-sets', { pattern: '17 3 * * *', tz: 'Europe/Budapest' }, { name: 'sync-sets' });
  await queue.upsertJobScheduler('catalog-enrich', { every: 30 * 60 * 1000 }, { name: 'enrich' });
  // ECB publishes around 16:00 CET on business days
  await queue.upsertJobScheduler('fx-sync', { pattern: '23 16,18 * * 1-5', tz: 'Europe/Berlin' }, { name: 'fx' });
  await queue.upsertJobScheduler('alerts', { every: env.alertsEveryMin * 60 * 1000 }, { name: 'alerts' });
  await queue.upsertJobScheduler('images', { every: 6 * 60 * 60 * 1000 }, { name: 'images' });
  await queue.upsertJobScheduler('cardmarket', { pattern: '41 4 * * *', tz: 'Europe/Budapest' }, { name: 'cardmarket' });
  await queue.upsertJobScheduler('cleanup', { every: 3 * 60 * 60 * 1000 }, { name: 'cleanup' });
  await queue.upsertJobScheduler('embed', { every: 10 * 60 * 1000 }, { name: 'embed' });
  await queue.add('cleanup', {});
  await queue.add('fx', {}, { jobId: 'fx-startup' });
  // the Cardmarket fix and a card detail run right away too, not only at their next scheduled time
  await queue.add('cardmarket', {});
  await queue.add('enrich', {});

  const worker = new Worker('catalog', async (job) => {
    const run = jobs[job.name];
    if (!run) throw new Error(`unknown job ${job.name}`);
    return run();
  }, { connection, concurrency: 1 });
  worker.on('failed', (job, err) => log.error({ job: job?.name, err: err.message }, 'job failed'));
  worker.on('completed', (job, result) => log.info({ job: job.name, result }, 'job completed'));
  closers.push(() => worker.close(), () => queue.close(), () => connection.quit());
  log.info('worker started (BullMQ)');
} else {
  if (env.redisUrl) log.warn({ redis: env.redisUrl }, 'Redis not reachable: using the in-process scheduler');
  // one job at a time, like the BullMQ worker with concurrency 1
  let chain: Promise<unknown> = Promise.resolve();
  const run = (name: string) => {
    chain = chain.then(async () => {
      const t = Date.now();
      try {
        const result = await jobs[name]!();
        log.info({ job: name, ms: Date.now() - t, result }, 'job completed');
      } catch (e) {
        log.error({ job: name, err: e instanceof Error ? e.message : String(e) }, 'job failed');
      }
    });
  };
  const every = (name: string, min: number) => {
    const h = setInterval(() => run(name), min * 60 * 1000);
    closers.push(async () => clearInterval(h));
  };
  run('fx');
  run('cleanup');
  run('images');
  run('alerts');
  // the card detail and the Cardmarket fix right away too: a deploy more often than every 30 minutes must not
  // keep putting off the card detail
  run('enrich');
  run('cardmarket');
  every('alerts', env.alertsEveryMin);
  every('enrich', 30);
  every('fx', 6 * 60);
  every('sync-sets', 24 * 60);
  every('cleanup', 3 * 60);
  every('images', 6 * 60);
  every('embed', 10);
  every('cardmarket', 24 * 60);
  closers.push(() => chain);
  log.info({ alertsEveryMin: env.alertsEveryMin }, 'worker started (in-process scheduler)');
}

const shutdown = async () => {
  log.info('shutting down');
  for (const c of closers) await c().catch(() => {});
  await pool.end();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
