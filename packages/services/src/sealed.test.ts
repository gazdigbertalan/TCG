import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import type { ListingSource, RawListing } from '@tcg/connectors';
import { cardSet, createDb, game, product, sql } from '@tcg/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isHotDeal } from './alerts.js';
import { getProductListings } from './listings.js';
import { listProducts, refreshProductListings, syncProducts } from './sealed.js';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });
const { db, pool } = createDb();
const rates = { EUR: 1, USD: 1.1, HUF: 400 };

const raw = (id: string, title: string, price: number): RawListing => ({
  marketplaceId: 'ebay_de', externalId: `sealed-test-${id}`, title, url: `https://example.test/${id}`, imageUrl: null,
  price, currency: 'EUR', shipping: 5, shippingCurrency: 'EUR', listingType: 'fixed', seller: 's', sellerFeedbackPct: 99.8,
  itemCountry: 'DE', conditionId: '1000', condition: 'New', endsAt: null, raw: {},
});
const queries: { q: string; sealed?: string }[] = [];
const source: ListingSource = {
  id: 'sealed-test',
  async search(q) {
    queries.push({ q: q.q, sealed: q.sealed });
    return [
      raw('a', 'Pokemon Sealtest Evolutions Elite Trainer Box Factory Sealed', 30),
      raw('b', 'Sealtest Evolutions ETB NEW SEALED English', 55),
      raw('c', 'Sealtest Evolutions Elite Trainer Box Sealed', 57),
      raw('d', 'Pokemon TCG Sealtest Evolutions ETB', 58),
      raw('e', 'Sealtest Evolutions Elite Trainer Box ETB', 60),
      raw('f', 'Sealtest Evolutions ETB factory sealed', 62),
      raw('g', 'Sealtest Evolutions ETB sealed in hand', 65),
      raw('empty', 'Sealtest Evolutions Elite Trainer Box EMPTY no cards', 8),
      raw('two', '2x Sealtest Evolutions Elite Trainer Box', 110),
      raw('pc', 'Sealtest Evolutions Pokemon Center Elite Trainer Box', 150),
      raw('jp', 'Sealtest Evolutions Elite Trainer Box Japanese', 40),
      raw('bundle', 'Sealtest Evolutions Booster Bundle', 25),
    ];
  },
};
const cfg = { source, marketplaces: ['ebay_de' as const], deliveryCountry: 'HU', maxAgeMinutes: 0, maxPages: 1, scanMaxPages: 1, dailyCallLimit: 0, landed: { dutyPct: 0, clearanceFeeEur: 10, iossLimitEur: 150 } };
let etbId = '';

const cleanup = async () => {
  await db.execute(sql`delete from listing where external_id like 'sealed-test-%'`);
  await db.execute(sql`delete from listing_fetch where source = 'sealed-test'`);
  await db.execute(sql`delete from card_set where catalog_key like 'sealed-test:%'`);
};

beforeAll(async () => {
  await cleanup();
  await db.insert(game).values({ id: 'pokemon', name: 'Pokémon TCG' }).onConflictDoNothing();
  await db.insert(cardSet).values([
    { gameId: 'pokemon', catalogKey: 'sealed-test:sv98.5', code: 'sv98.5', name: 'Sealtest Evolutions', series: 'Scarlet & Violet', releaseDate: '2099-01-01' },
    { gameId: 'pokemon', catalogKey: 'sealed-test:sv98p', code: 'sv98p', name: 'Sealtest Promos', series: 'Scarlet & Violet' },
  ]);
  await syncProducts(db);
  etbId = (await listProducts(db, { q: 'sealtest etb' }))[0]!.id;
});

afterAll(async () => {
  await cleanup();
  await pool.end();
});

describe('sealed products', () => {
  it('creates the products a special set is sold as, none for promos, and only once', async () => {
    const mine = await listProducts(db, { q: 'sealtest' });
    expect(mine.map((p) => p.name)).toEqual(['Sealtest Evolutions Elite Trainer Box', 'Sealtest Evolutions Booster Bundle', 'Sealtest Evolutions Booster Pack']);
    expect(await syncProducts(db)).toBe(0);
    const n = await db.execute<{ n: number }>(sql`select count(*)::int as n from ${product} where catalog_key like 'sealed:sv98%'`);
    expect(n.rows[0]!.n).toBe(3);
  });

  it('searches the sealed boxes category and keeps only real single ETBs in English', async () => {
    await refreshProductListings(db, cfg, etbId);
    expect(queries.at(-1)).toEqual({ q: 'pokemon Sealtest Evolutions elite trainer box', sealed: 'boxes' });
    const views = await getProductListings(db, etbId, { displayCurrency: 'EUR', rates, deliveryCountry: 'HU', landed: cfg.landed });
    expect(views.map((v) => v.externalId).sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((x) => `sealed-test-${x}`));
    expect(views[0]!.product).toMatchObject({ id: etbId, kind: 'etb' });
  });

  it('rates against the other asks and flags a lone cheap box as a hot deal', async () => {
    const views = await getProductListings(db, etbId, { displayCurrency: 'EUR', rates, deliveryCountry: 'HU', landed: cfg.landed });
    const cheap = views.find((v) => v.externalId === 'sealed-test-a')!;
    expect(cheap.deal?.reference.source).toBe('listings');
    expect(cheap.deal?.diffPct).toBeLessThan(-25);
    expect(isHotDeal(cheap)).toBe(true);
    expect(isHotDeal(views.find((v) => v.externalId === 'sealed-test-b')!)).toBe(false);
  });
});
