import { MARKETPLACE_IDS, dealLabelsOn } from '@tcg/services';
import { DISPLAY_CURRENCIES, EU_COUNTRIES, GRADERS, parseCardQuery } from '@tcg/core';
import { sql, type Db } from '@tcg/db';
import type { FxRates } from '@tcg/core';
import {
  cardHistory, evaluateCard, getCardListings, getLatestRates, getListings, hotDealConfigFromEnv, loadCandidates, refreshCardListings, refreshQuery,
  type ListingFilters, type ListingsConfig,
} from '@tcg/services';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

const csv = <const T extends readonly [string, ...string[]]>(values: T) =>
  z.string().optional()
    .transform((s) => (s ? s.split(',').map((x) => x.trim()).filter(Boolean) : undefined))
    .pipe(z.array(z.enum(values)).optional());

const Filters = z.object({
  grading: z.enum(['all', 'raw', 'graded']).default('all'),
  graders: csv(GRADERS),
  minGrade: z.coerce.number().min(1).max(10).optional(),
  maxGrade: z.coerce.number().min(1).max(10).optional(),
  markets: csv(MARKETPLACE_IDS),
  /** 'auto' = refresh from the marketplace if the cache is stale; 'never' = cached only */
  refresh: z.enum(['auto', 'never', 'force']).default('auto'),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  currency: z.enum(DISPLAY_CURRENCIES).default('EUR'),
  /** Buyer's country for landed cost; defaults to the server's DELIVERY_COUNTRY */
  country: z.enum(EU_COUNTRIES).optional(),
  sort: z.enum(['price', 'deal', 'ending']).default('price'),
  /** buyNow = fixed-price listings only, auction = auctions only */
  type: z.enum(['all', 'buyNow', 'auction']).default('all'),
});

const toFilters = (f: z.infer<typeof Filters>, rates: FxRates, cfg: ListingsConfig): ListingFilters => ({
  displayCurrency: f.currency, rates,
  deliveryCountry: f.country ?? cfg.deliveryCountry, landed: cfg.landed, sort: f.sort,
  // a grade filter implies graded listings
  grading: f.minGrade != null || f.maxGrade != null || f.graders?.length ? 'graded' : f.grading,
  graders: f.graders, minGrade: f.minGrade, maxGrade: f.maxGrade, marketplaces: f.markets, type: f.type, limit: f.limit,
});

export async function listingRoutes(app: FastifyInstance, db: Db, cfg: ListingsConfig) {
  const meta = (refreshed: unknown) => ({ source: cfg.source.id, demo: cfg.source.id === 'ebay-demo', deliveryCountry: cfg.deliveryCountry, refreshed });

  /** Live listings for one catalog card, e.g. /v1/cards/:id/listings?graders=PSA&minGrade=8 */
  app.get('/cards/:id/listings', async (req, reply) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const f = Filters.parse(req.query);
    let refreshed = null;
    if (f.refresh !== 'never') {
      // the app waits for one result page per site (a few seconds); the deeper pages (up to ~1 000 listings per
      // site, a minute or more) are read in the background and show on the next visit
      const force = f.refresh === 'force';
      refreshed = await refreshCardListings(db, cfg, id, { force, maxPages: 1 });
      if (!refreshed) return reply.status(404).send({ error: 'not_found' });
      if (cfg.maxPages > 1 && refreshed.some((r) => !r.cached && !r.error)) {
        refreshCardListings(db, cfg, id, { force: true })
          .catch((err) => req.log.warn({ err: String(err) }, 'deep listing refresh failed'));
      }
    }
    const fx = await getLatestRates(db);
    // fresh marketplace data: check watches and hot deals in the background (every user's browsing feeds the alerts)
    if (refreshed?.some((r) => r.fetched > 0)) {
      evaluateCard(db, id, fx.rates, cfg.deliveryCountry, cfg, hotDealConfigFromEnv())
        .catch((err) => req.log.warn({ err: String(err) }, 'alert evaluation failed'));
    }
    const items = await getCardListings(db, id, toFilters(f, fx.rates, cfg));
    return { ...meta(refreshed), deliveryCountry: f.country ?? cfg.deliveryCountry, currency: f.currency, fxDate: fx.date, items };
  });

  /** The listings a median ask was taken from, by id (the sample sheet): stored data only, cheapest first. */
  app.post('/cards/:id/listings/sample', async (req, reply) => {
    if (!dealLabelsOn()) return reply.code(404).send({ error: 'deal labels are off' });
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const b = z.object({
      ids: z.array(z.uuid()).min(1).max(1000),
      currency: z.enum(DISPLAY_CURRENCIES).default('EUR'),
      country: z.enum(EU_COUNTRIES).optional(),
    }).parse(req.body);
    const fx = await getLatestRates(db);
    const items = await getCardListings(db, id, {
      displayCurrency: b.currency, rates: fx.rates, deliveryCountry: b.country ?? cfg.deliveryCountry, landed: cfg.landed,
      sort: 'price', listingIds: b.ids, limit: 1000,
    });
    return { currency: b.currency, items };
  });

  /**
   * Free-text search across the marketplace, e.g. /v1/listings/search?q=Pikachu&graders=PSA&minGrade=5
   * Results are matched to catalog cards; listings we cannot tie to a card are left out.
   */
  app.get('/listings/search', async (req) => {
    const f = Filters.parse(req.query);
    const { q } = z.object({ q: z.string().trim().min(2).max(100) }).parse(req.query);
    const parsed = parseCardQuery(q);
    const candidates = parsed.name ? await loadCandidates(db, parsed.name, 150) : [];
    let refreshed = null;
    if (f.refresh !== 'never' && candidates.length) {
      // add the grader to the marketplace keywords so eBay returns slabs first ("Pikachu PSA")
      const kw = f.graders?.length === 1 ? `${q} ${f.graders[0]}` : q;
      refreshed = await refreshQuery(db, cfg, kw, candidates, { force: f.refresh === 'force' });
    }
    let ids = candidates.map((c) => c.id);
    if (parsed.number) {
      const narrowed = candidates.filter((c) => c.numberNormalized === parsed.number).map((c) => c.id);
      if (narrowed.length) ids = narrowed;
    }
    const fx = await getLatestRates(db);
    const items = await getListings(db, ids, toFilters(f, fx.rates, cfg));
    return { ...meta(refreshed), deliveryCountry: f.country ?? cfg.deliveryCountry, currency: f.currency, fxDate: fx.date, query: parsed, items };
  });

  /**
   * Price history of a card for one grade, e.g. /v1/cards/:id/history?grade=PSA:10&days=90&currency=HUF
   * In demo mode the points are generated around today's prices (marked demo).
   */
  app.get('/cards/:id/history', async (req, reply) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const q = z.object({
      grade: z.string().regex(/^(raw|[A-Z]+:\d+(\.\d)?)$/).default('raw'),
      days: z.coerce.number().int().refine((d) => [7, 30, 90, 365].includes(d)).default(30),
      currency: z.enum(DISPLAY_CURRENCIES).default('EUR'),
    }).parse(req.query);
    const exists = await db.execute(sql`select 1 from card where id = ${id}`);
    if (!exists.rows.length) return reply.status(404).send({ error: 'not_found' });
    const fx = await getLatestRates(db);
    let demo: { lowestAsk: number | null } | undefined;
    if (cfg.source.id === 'ebay-demo') {
      const [grader, grade] = q.grade === 'raw' ? [] : q.grade.split(':');
      const cheapest = (await getCardListings(db, id, {
        displayCurrency: q.currency, rates: fx.rates, type: 'buyNow', limit: 1,
        grading: q.grade === 'raw' ? 'raw' : 'graded',
        ...(grader ? { graders: [grader], minGrade: Number(grade), maxGrade: Number(grade) } : {}),
      }))[0];
      demo = { lowestAsk: cheapest?.converted?.total ?? null };
    }
    return cardHistory(db, id, { gradeKey: q.grade, days: q.days, currency: q.currency, rates: fx.rates, demo });
  });

  /** Marketplaces we search, for the app's filter chips */
  app.get('/marketplaces', async () => {
    const r = await db.execute(sql`select id, name, base_currency as currency, country from marketplace order by id`);
    return { items: r.rows.filter((m) => cfg.marketplaces.includes(m.id as never)) };
  });
}
