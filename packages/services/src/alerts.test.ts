/** Integration tests (real Postgres): watch alerts, hot deals for premium users, push sending. */
import type { ListingSource, RawListing } from '@tcg/connectors';
import { appUser, card, cardSet, createDb, game, pushToken, referencePrice, sql, watch } from '@tcg/db';
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { evaluateCard, isHotDeal, watchRules } from './alerts.js';
import { getCardListings, refreshCardListings, type ListingView } from './listings.js';
import { sendPendingPushes } from './push.js';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });
const { db, pool } = createDb();
const rates = { EUR: 1, USD: 1.1, GBP: 0.85, HUF: 400 };

const raw = (id: string, title: string, price: number, extra: Partial<RawListing> = {}): RawListing => ({
  marketplaceId: 'ebay_us', externalId: `alert-test-${id}`, title, url: `https://example.test/${id}`, imageUrl: null,
  price, currency: 'USD', shipping: 5.5, shippingCurrency: 'USD', listingType: 'fixed', seller: 's', sellerFeedbackPct: 99.5,
  itemCountry: 'US', conditionId: '4000', condition: null, endsAt: null, raw: {}, ...extra,
});
const source: ListingSource = {
  id: 'alert-test',
  async search() {
    return [
      raw('hot', 'Alertazard 4/102 Base Set Holo Near Mint NM', 49.5),           // 50 EUR vs 100 → -50 %
      raw('fair', 'Alertazard 4/102 Base Set Holo NM', 99),                       // ~95 EUR → fair
      raw('worn', 'Alertazard 4/102 Base Set Holo Played', 33),                   // worn: never a deal
      raw('auction', 'Alertazard 4/102 Base Set Holo NM', 22, { listingType: 'auction' }),
      raw('psa9', 'Alertazard 4/102 Base Set PSA 9 MINT', 324.5, { conditionId: '2750' }), // 300 EUR
    ];
  },
};
const cfg = { source, marketplaces: ['ebay_us' as const], deliveryCountry: 'HU', maxAgeMinutes: 15, maxPages: 1, scanMaxPages: 1, dailyCallLimit: 0, landed: { dutyPct: 0, clearanceFeeEur: 10, iossLimitEur: 150 } };
let cardId = '';
let pro = '';
let free = '';

const cleanup = async () => {
  await db.execute(sql`delete from listing where external_id like 'alert-test-%'`);
  await db.execute(sql`delete from listing_fetch where source = 'alert-test'`);
  await db.execute(sql`delete from card_set where catalog_key like 'alert-test:%'`);
  await db.execute(sql`delete from app_user where auth_subject like 'alert-test-%'`);
};

beforeAll(async () => {
  await cleanup();
  await db.insert(game).values({ id: 'pokemon', name: 'Pokémon TCG' }).onConflictDoNothing();
  const [s] = await db.insert(cardSet).values({ gameId: 'pokemon', catalogKey: 'alert-test:base', code: 'x', name: 'Base Set', officialCount: 102 }).returning();
  const [c] = await db.insert(card).values({ gameId: 'pokemon', setId: s!.id, catalogKey: 'alert-test:base-4', name: 'Alertazard', nameNormalized: 'alertazard', number: '4', numberNormalized: '4' }).returning();
  cardId = c!.id;
  await db.insert(referencePrice).values({ cardId, variant: 'holo', gradeKey: 'raw', source: 'cardmarket', priceType: 'trend', value: '100', currency: 'EUR', asOfDate: '2026-12-01' });
  const users = await db.insert(appUser).values([
    { authSubject: 'alert-test-pro', email: 'pro@example.test', plan: 'pro', displayCurrency: 'HUF', locale: 'hu' },
    { authSubject: 'alert-test-free', email: 'free@example.test', plan: 'free' },
  ]).returning();
  pro = users[0]!.id;
  free = users[1]!.id;
  // the free user watches PSA 9+ with a target of 310 EUR
  await db.insert(watch).values({ userId: free, kind: 'card', cardId, query: { grader: 'PSA', minGrade: 9 }, queryHash: 'x', targetPrice: '310', targetCurrency: 'EUR', notifyUnderpriced: true });
  await db.insert(pushToken).values({ userId: pro, token: 'ExponentPushToken[alert-test]', platform: 'android' });
  await refreshCardListings(db, cfg, cardId);
});
afterAll(async () => { await cleanup(); await pool.end(); });

const views = () => getCardListings(db, cardId, { displayCurrency: 'EUR', rates, deliveryCountry: 'HU' });
const byId = (vs: ListingView[], id: string) => vs.find((v) => v.externalId === `alert-test-${id}`)!;

describe('rules', () => {
  it('flags only a trustworthy, clearly underpriced fixed-price NM listing as a hot deal', async () => {
    const vs = await views();
    expect(isHotDeal(byId(vs, 'hot'))).toBe(true);
    expect(isHotDeal(byId(vs, 'fair'))).toBe(false);
    expect(isHotDeal(byId(vs, 'worn'))).toBe(false);
    expect(isHotDeal(byId(vs, 'auction'))).toBe(false);
  });

  it('matches watches on grade and target price', async () => {
    const vs = await views();
    const w = { query: { grader: 'PSA', minGrade: 9 }, targetPrice: 310, targetCurrency: 'EUR', notifyUnderpriced: true };
    expect(watchRules(w, byId(vs, 'psa9'), rates)).toEqual(['target_price']);
    expect(watchRules(w, byId(vs, 'hot'), rates)).toEqual([]); // raw, not PSA
    expect(watchRules({ ...w, targetPrice: 200 }, byId(vs, 'psa9'), rates)).toEqual([]);
  });
});

describe('evaluateCard', () => {
  it('alerts the watcher and tells premium users about the hot deal, once', async () => {
    const hot = { minPct: 35, maxPct: 85, minReferenceEur: 25, minMatchConfidence: 0.85, minSellerFeedbackPct: 95, minAskSample: 6, minGapPct: 20, sealedMinPct: 25, sealedMinSellerFeedbackPct: 98 };
    const first = await evaluateCard(db, cardId, rates, 'HU', cfg, hot);
    expect(first).toMatchObject({ alerts: 1, hotDeals: 1 });
    const again = await evaluateCard(db, cardId, rates, 'HU', cfg, hot);
    expect(again).toMatchObject({ alerts: 0, hotDeals: 0 });

    const notes = await db.execute<{ user_id: string; kind: string; title: string; body: string }>(sql`
      select user_id, kind, title, body from notification
      where card_id = ${cardId} and user_id in (${pro}, ${free}) order by kind`); // other premium users in the dev db get one too
    expect(notes.rows).toHaveLength(2);
    const proNote = notes.rows.find((n) => n.user_id === pro)!;
    expect(proNote.kind).toBe('hot_deal');
    expect(proNote.title).toContain('-50% Raw Alertazard 4/102');
    // in the pro user's currency and language
    expect(proNote.body).toMatch(/Ft szállítással · piaci ár .*Ft · eBay US/);
    const freeNote = notes.rows.find((n) => n.user_id === free)!;
    expect(freeNote).toMatchObject({ kind: 'watch' });
    expect(freeNote.title).toContain('Target hit: PSA 9 Alertazard 4/102');
  });

  it('sends pushes once, skipping users without a device', async () => {
    const calls: unknown[] = [];
    const fakeFetch = (async (_url: string, init: { body: string }) => {
      const msgs = JSON.parse(init.body) as unknown[];
      calls.push(...msgs);
      return new Response(JSON.stringify({ data: msgs.map(() => ({ status: 'ok', id: 'x' })) }), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await sendPendingPushes(db, fakeFetch);
    expect(r.sent).toBeGreaterThanOrEqual(1);
    expect(calls.some((m) => (m as { to: string }).to === 'ExponentPushToken[alert-test]')).toBe(true);
    const again = await sendPendingPushes(db, fakeFetch);
    expect(again.sent).toBe(0);
  });
});
