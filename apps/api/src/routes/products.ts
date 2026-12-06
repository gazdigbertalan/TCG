import { convert, DISPLAY_CURRENCIES, EU_COUNTRIES, PRODUCT_KINDS, roundMoney } from '@tcg/core';
import { sql, type Db } from '@tcg/db';
import {
  getLatestRates, getProduct, getProductListings, isHotDeal, listProducts, MARKETPLACE_IDS, refreshProductListings,
  type ListingsConfig,
} from '@tcg/services';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

const ListFilters = z.object({
  q: z.string().trim().max(100).optional(),
  kind: z.enum(PRODUCT_KINDS as [string, ...string[]]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(60),
  currency: z.enum(DISPLAY_CURRENCIES).default('EUR'),
});

const ListingFilters = z.object({
  refresh: z.enum(['auto', 'never', 'force']).default('auto'),
  currency: z.enum(DISPLAY_CURRENCIES).default('EUR'),
  country: z.enum(EU_COUNTRIES).optional(),
  sort: z.enum(['price', 'deal', 'ending']).default('price'),
  type: z.enum(['all', 'buyNow', 'auction']).default('all'),
  markets: z.string().optional()
    .transform((s) => (s ? s.split(',').map((x) => x.trim()).filter(Boolean) : undefined))
    .pipe(z.array(z.enum(MARKETPLACE_IDS)).optional()),
});

export async function productRoutes(app: FastifyInstance, db: Db, cfg: ListingsConfig) {
  /** Sealed products, newest sets first, with the cheapest stored buy-now offer (item + shipping) where known. */
  app.get('/products', async (req) => {
    const f = ListFilters.parse(req.query);
    const items = await listProducts(db, { q: f.q, kind: f.kind as never, limit: f.limit });
    const fx = await getLatestRates(db);
    const lowest = new Map<string, { value: number; count: number }>();
    if (items.length) {
      const r = await db.execute<{ product_id: string; total: string; currency: string }>(sql`
        select product_id, price + shipping as total, currency from listing
        where product_id in (${sql.join(items.map((p) => sql`${p.id}`), sql`, `)})
          and ended_at is null and last_seen_at > now() - interval '24 hours'
          and listing_type <> 'auction' and shipping is not null`);
      for (const row of r.rows) {
        const v = convert(Number(row.total), row.currency.trim(), f.currency, fx.rates);
        if (v == null) continue;
        const cur = lowest.get(row.product_id);
        lowest.set(row.product_id, { value: Math.min(cur?.value ?? Infinity, v), count: (cur?.count ?? 0) + 1 });
      }
    }
    return {
      currency: f.currency,
      items: items.map((p) => {
        const l = lowest.get(p.id);
        return { ...p, lowestAsk: l ? roundMoney(l.value, f.currency) : null, listingCount: l?.count ?? 0 };
      }),
    };
  });

  app.get('/products/:id', async (req, reply) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const p = await getProduct(db, id);
    return p ?? reply.status(404).send({ error: 'not_found' });
  });

  /** Live listings of one sealed product; deals are rated against the median of the other asks. */
  app.get('/products/:id/listings', async (req, reply) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const f = ListingFilters.parse(req.query);
    let refreshed = null;
    if (f.refresh !== 'never') {
      refreshed = await refreshProductListings(db, cfg, id, { force: f.refresh === 'force' });
      if (!refreshed) return reply.status(404).send({ error: 'not_found' });
    }
    const fx = await getLatestRates(db);
    const country = f.country ?? cfg.deliveryCountry;
    const items = await getProductListings(db, id, {
      displayCurrency: f.currency, rates: fx.rates, deliveryCountry: country, landed: cfg.landed, sort: f.sort, type: f.type, marketplaces: f.markets,
    });
    // hot-deal flag needs EUR prices: rate a EUR copy of the list, then mark the requested one
    const hot = new Set<string>();
    if (items.length) {
      const eur = f.currency === 'EUR' ? items : await getProductListings(db, id, { displayCurrency: 'EUR', rates: fx.rates, deliveryCountry: country, landed: cfg.landed });
      for (const v of eur) if (isHotDeal(v)) hot.add(v.id);
    }
    return {
      source: cfg.source.id, demo: cfg.source.id === 'ebay-demo', refreshed,
      deliveryCountry: country, currency: f.currency, fxDate: fx.date,
      items: items.map((v) => ({ ...v, hotDeal: hot.has(v.id) })),
    };
  });
}
