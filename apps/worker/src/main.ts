/**
 * Background worker. Queues:
 *  - catalog: daily set/card sync + rolling enrichment (rarity, variants, raw prices)
 * Later: ingest (eBay listings), watch (watchlist checks), notify (push/email).
 */
import { TcgdexCatalogSource } from '@tcg/connectors';
import { createDb } from '@tcg/db';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { env, log } from './env.js';
import { enrichCards, syncSets } from './jobs/catalog.js';
import { syncFxRates } from '@tcg/services';

const connection = new Redis(env.redisUrl, { maxRetriesPerRequest: null });
const { db, pool } = createDb(env.databaseUrl);
const catalogSource = new TcgdexCatalogSource({ lang: env.tcgdexLang });

const catalogQueue = new Queue('catalog', { connection });

// Idempotent schedulers: re-running the worker updates, never duplicates.
await catalogQueue.upsertJobScheduler('catalog-sync-sets', { pattern: '17 3 * * *', tz: 'Europe/Budapest' }, { name: 'sync-sets' });
await catalogQueue.upsertJobScheduler('catalog-enrich', { every: 30 * 60 * 1000 }, { name: 'enrich' });
// ECB publishes around 16:00 CET on business days
await catalogQueue.upsertJobScheduler('fx-sync', { pattern: '23 16,18 * * 1-5', tz: 'Europe/Berlin' }, { name: 'fx' });
await catalogQueue.add('fx', {}, { jobId: 'fx-startup' }); // make sure rates exist right after deploy

const worker = new Worker('catalog', async (job) => {
  switch (job.name) {
    case 'sync-sets': return syncSets(db, catalogSource, log);
    case 'enrich': return enrichCards(db, catalogSource, log, { limit: env.enrichBatch });
    case 'fx': return syncFxRates(db).then((fx) => ({ date: fx.date, currencies: Object.keys(fx.rates).length }));
    default: throw new Error(`unknown job ${job.name}`);
  }
}, { connection, concurrency: 1 });

worker.on('failed', (job, err) => log.error({ job: job?.name, err: err.message }, 'job failed'));
worker.on('completed', (job) => log.info({ job: job.name }, 'job completed'));
log.info('worker started');

const shutdown = async () => {
  log.info('shutting down');
  await worker.close();
  await catalogQueue.close();
  await connection.quit();
  await pool.end();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
