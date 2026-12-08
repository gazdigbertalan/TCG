import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import type { ListingSource, RawListing } from '@tcg/connectors';
import { card, cardSet, createDb, game, listing, sql } from '@tcg/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { refreshCardListings } from './listings.js';
import { callsLast24h, cleanup, recordCalls } from './usage.js';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });
const { db, pool } = createDb();
const SRC = 'ebay';
let calls = 0;
const source: ListingSource = {
  id: 'ebay',
  async search(q) {
    calls++;
    if (q.stats) { q.stats.calls += 2; q.stats.total = 300; }
    const r: RawListing = {
      marketplaceId: q.marketplace, externalId: `usage-test-${calls}`, title: 'Usagetestmon 7/99 PSA 9', url: 'https://example.test/u', imageUrl: null,
      price: 10, currency: 'EUR', shipping: 1, shippingCurrency: 'EUR', listingType: 'fixed', seller: null, sellerFeedbackPct: 99,
      itemCountry: 'DE', conditionId: '2750', condition: 'Graded', endsAt: null, raw: { big: 'payload' },
    };
    return [r];
  },
};
const cfg = {
  source, marketplaces: ['ebay_de' as const], deliveryCountry: 'HU', maxAgeMinutes: 0, maxPages: 2, scanMaxPages: 1, dailyCallLimit: 0,
  landed: { dutyPct: 0, clearanceFeeEur: 0, iossLimitEur: 150 },
};
let cardId = '';

beforeAll(async () => {
  await db.execute(sql`delete from api_usage where source = ${SRC}`);
  await db.execute(sql`delete from listing where external_id like 'usage-test-%'`);
  await db.execute(sql`delete from listing_fetch where query like 'Usagetestmon%'`);
  await db.insert(game).values({ id: 'pokemon', name: 'Pokémon TCG' }).onConflictDoNothing();
  const [s] = await db.insert(cardSet).values({ gameId: 'pokemon', catalogKey: 'usage-test:set', code: 'ust', name: 'Usage Test', officialCount: 99 })
    .onConflictDoUpdate({ target: cardSet.catalogKey, set: { name: 'Usage Test' } }).returning();
  const [c] = await db.insert(card).values({ gameId: 'pokemon', setId: s!.id, catalogKey: 'usage-test:7', name: 'Usagetestmon', nameNormalized: 'usagetestmon', number: '7', numberNormalized: '7' })
    .onConflictDoUpdate({ target: card.catalogKey, set: { name: 'Usagetestmon' } }).returning();
  cardId = c!.id;
});
afterAll(async () => {
  await db.execute(sql`delete from api_usage where source = ${SRC}`);
  await db.execute(sql`delete from listing where external_id like 'usage-test-%'`);
  await pool.end();
});

describe('eBay call accounting', () => {
  it('counts every page and stops at the daily limit', async () => {
    await refreshCardListings(db, cfg, cardId, { force: true });
    expect(await callsLast24h(db, SRC)).toBe(2);
    await recordCalls(db, SRC, 10);
    expect(await callsLast24h(db, SRC)).toBe(12);
    const before = calls;
    const res = await refreshCardListings(db, { ...cfg, dailyCallLimit: 12 }, cardId, { force: true });
    expect(calls).toBe(before);
    expect(res?.[0]).toMatchObject({ cached: true, error: 'daily eBay call limit reached' });
  });
});

describe('cleanup', () => {
  it('drops listings not seen for two days and stored payloads', async () => {
    const [l] = await db.select().from(listing).where(sql`external_id like 'usage-test-%'`).limit(1);
    expect(l!.rawPayload).toBeNull(); // new listings no longer keep the payload
    await db.execute(sql`update listing set raw_payload = '{"x":1}'::jsonb where id = ${l!.id}`);
    const r1 = await cleanup(db);
    expect(r1.payloads).toBeGreaterThanOrEqual(1);
    await db.execute(sql`update listing set last_seen_at = now() - interval '3 days' where id = ${l!.id}`);
    const r2 = await cleanup(db);
    expect(r2.listings).toBeGreaterThanOrEqual(1);
    expect((await db.execute(sql`select 1 from listing where id = ${l!.id}`)).rows).toHaveLength(0);
  });
});
