/** Price history (daily record, chart series, demo series) and price-cut alerts. Real Postgres. */
import type { ListingSource, RawListing } from '@tcg/connectors';
import { appUser, card, cardSet, createDb, game, referencePrice, sql, watch } from '@tcg/db';
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildMessage, evaluateCard, priceCutPct } from './alerts.js';
import { cardHistory, demoSeries } from './history.js';
import { getCardListings, processListing, refreshCardListings, saveListings } from './listings.js';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });
const { db, pool } = createDb();
const rates = { EUR: 1, USD: 1.1, HUF: 400 };

const raw = (id: string, title: string, price: number, extra: Partial<RawListing> = {}): RawListing => ({
  marketplaceId: 'ebay_us', externalId: `hist-test-${id}`, title, url: `https://example.test/${id}`, imageUrl: null,
  price, currency: 'USD', shipping: 5.5, shippingCurrency: 'USD', listingType: 'fixed', seller: 's', sellerFeedbackPct: 99.5,
  itemCountry: 'US', conditionId: '4000', condition: null, endsAt: null, raw: {}, ...extra,
});
let cheapPrice = 49.5;
const source: ListingSource = {
  id: 'hist-test',
  async search() {
    return [
      raw('cheap', 'Histozard 4/102 Base Set Holo NM', cheapPrice),
      raw('mid', 'Histozard 4/102 Base Set Holo NM', 104.5),
      raw('worn', 'Histozard 4/102 Base Set Holo Played', 5.5),
      raw('auction', 'Histozard 4/102 Base Set Holo NM', 1, { listingType: 'auction' }),
      raw('demo', 'Histozard 4/102 Base Set Holo NM', 2, { demo: true }),
      raw('psa10', 'Histozard 4/102 Base Set PSA 10 GEM MINT', 544.5, { conditionId: '2750' }),
    ];
  },
};
const cfg = { source, marketplaces: ['ebay_us' as const], deliveryCountry: 'HU', maxAgeMinutes: 0, maxPages: 1, scanMaxPages: 1, dailyCallLimit: 0, landed: { dutyPct: 0, clearanceFeeEur: 10, iossLimitEur: 150 } };
const hot = { minPct: 99, maxPct: 100, minReferenceEur: 1e9, minMatchConfidence: 1, minSellerFeedbackPct: 100, minAskSample: 99, minGapPct: 100, sealedMinPct: 100, sealedMinSellerFeedbackPct: 100 };
let cardId = '';
let user = '';
let today = '';
const daysAgo = (n: number) => new Date(new Date(`${today}T00:00:00Z`).getTime() - n * 86_400_000).toISOString().slice(0, 10);

const cleanup = async () => {
  await db.execute(sql`delete from listing where external_id like 'hist-test-%'`);
  await db.execute(sql`delete from listing_fetch where source = 'hist-test'`);
  await db.execute(sql`delete from card_set where catalog_key like 'hist-test:%'`);
  await db.execute(sql`delete from app_user where auth_subject like 'hist-test-%'`);
};

beforeAll(async () => {
  await cleanup();
  today = String((await db.execute<{ d: string }>(sql`select current_date::text as d`)).rows[0]!.d);
  await db.insert(game).values({ id: 'pokemon', name: 'Pokémon TCG' }).onConflictDoNothing();
  const [s] = await db.insert(cardSet).values({ gameId: 'pokemon', catalogKey: 'hist-test:base', code: 'x', name: 'Base Set', officialCount: 102 }).returning();
  const [c] = await db.insert(card).values({ gameId: 'pokemon', setId: s!.id, catalogKey: 'hist-test:base-4', name: 'Histozard', nameNormalized: 'histozard', number: '4', numberNormalized: '4' }).returning();
  cardId = c!.id;
  const ref = (priceType: string, value: string, asOfDate: string) =>
    ({ cardId, variant: 'holo', gradeKey: 'raw', source: 'cardmarket', priceType, value, currency: 'EUR', asOfDate });
  await db.insert(referencePrice).values([
    ref('trend', '90', daysAgo(20)), ref('trend', '95', daysAgo(10)), ref('trend', '100', today),
    ref('avg7', '98', today), ref('avg30', '92', today),
    ref('trend', '50', daysAgo(60)), // outside a 30-day range
  ]);
  const [u] = await db.insert(appUser).values({ authSubject: 'hist-test-user', plan: 'free', locale: 'en' }).returning();
  user = u!.id;
  await db.insert(watch).values({ userId: user, kind: 'card', cardId, query: { grading: 'raw' }, queryHash: 'x', notifyUnderpriced: false, dropPct: 15 });
  await refreshCardListings(db, cfg, cardId);
  await evaluateCard(db, cardId, rates, 'HU', cfg, hot);
});

afterAll(async () => {
  await cleanup();
  await pool.end();
});

describe('daily price record', () => {
  it('stores the cheapest and median buy-now ask and the reference per grade, without demo, auction or worn copies', async () => {
    const r = await db.execute<Record<string, unknown>>(sql`
      select grade_key, ref_price_eur, min_ask_eur, median_ask_eur, active_listings from price_daily where card_id = ${cardId} order by grade_key`);
    expect(r.rows.map((x) => [x.grade_key, x.ref_price_eur, x.min_ask_eur, x.median_ask_eur, x.active_listings])).toEqual([
      ['PSA:10', null, '500.00', '500.00', 1],
      ['raw', '100.00', '50.00', '75.00', 2],
    ]);
  });
});

describe('cardHistory', () => {
  it('raw: Cardmarket trend per day plus today\'s lowest ask, in the display currency', async () => {
    const h = await cardHistory(db, cardId, { gradeKey: 'raw', days: 30, currency: 'HUF', rates });
    expect(h.grades).toEqual(['raw', 'PSA:10']);
    expect(h.points).toEqual([
      { date: daysAgo(20), market: 36000, lowestAsk: null },
      { date: daysAgo(10), market: 38000, lowestAsk: null },
      { date: today, market: 40000, lowestAsk: 20000 },
    ]);
    expect(h.marketSource).toEqual({ source: 'cardmarket', priceType: 'trend' });
    expect(h.averages).toEqual({ trend: 40000, avg7: 39200, avg30: 36800 });
    expect(h.demo).toBe(false);
  });

  it('graded without a market reference: the lowest ask only', async () => {
    const h = await cardHistory(db, cardId, { gradeKey: 'PSA:10', days: 7, currency: 'EUR', rates });
    expect(h.points).toEqual([{ date: today, market: null, lowestAsk: 500 }]);
    expect(h.averages).toBeNull();
  });

  it('demo mode: one generated point a day ending at today\'s prices', async () => {
    const h = await cardHistory(db, cardId, { gradeKey: 'raw', days: 30, currency: 'EUR', rates, demo: { lowestAsk: 44 }, today });
    expect(h.demo).toBe(true);
    expect(h.points).toHaveLength(30);
    expect(h.points[0]!.date).toBe(daysAgo(29));
    expect(h.points.at(-1)).toEqual({ date: today, market: 100, lowestAsk: 44 });
  });
});

describe('demoSeries', () => {
  it('is the same on every call and stays positive', () => {
    const a = demoSeries('x', 90, 100, 80, 'EUR', '2026-12-06');
    expect(demoSeries('x', 90, 100, 80, 'EUR', '2026-12-06')).toEqual(a);
    expect(a.every((p) => p.market! > 0 && p.lowestAsk! > 0)).toBe(true);
    expect(demoSeries('y', 90, 100, 80, 'EUR', '2026-12-06')).not.toEqual(a);
  });
});

describe('price-cut alerts', () => {
  it('priceCutPct compares price + shipping with the earlier high', () => {
    expect(priceCutPct({ price: 80, shipping: 5 }, 100)).toBe(15);
    expect(priceCutPct({ price: 100, shipping: 5 }, 100)).toBeNull();
    expect(priceCutPct({ price: 80, shipping: null }, null)).toBeNull();
  });

  it('alerts once when a seller cuts a watched listing by at least the threshold', async () => {
    const alerts = () => db.execute<{ rule: string; title: string; body: string }>(sql`
      select e.rule, n.title, n.body from alert_event e join notification n on n.alert_event_id = e.id where n.user_id = ${user}`);
    expect((await alerts()).rows).toEqual([]);
    cheapPrice = 39.5; // 55 → 45 USD incl. shipping: −18 %
    await refreshCardListings(db, cfg, cardId, { force: true });
    await evaluateCard(db, cardId, rates, 'HU', cfg, hot);
    await evaluateCard(db, cardId, rates, 'HU', cfg, hot);
    const rows = (await alerts()).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.rule).toBe('price_drop');
    expect(rows[0]!.title).toBe('✂️ Price cut −18%: Raw Histozard 4/102');
    expect(rows[0]!.body).toMatch(/^€40\.91 incl\. shipping \(was €50\.00\)/);
  });

  it('writes the price cut in the user\'s language', async () => {
    const v = (await getCardListings(db, cardId, { displayCurrency: 'EUR', rates })).find((x) => x.externalId === 'hist-test-cheap')!;
    const m = buildMessage('price_drop', v, 'HUF', rates, 'hu', 55);
    expect(m.title).toBe('✂️ Árcsökkentés −18%: Raw Histozard 4/102');
    expect(m.body).toMatch(/Ft szállítással \(korábban 20\s000\sFt\)/);
  });
});

describe('gapToNext', () => {
  it('measures how far a listing undercuts the next ask', async () => {
    const { gapToNext } = await import('./listings.js');
    expect(gapToNext([255, 258, 273, 297, 320, 540, 600], 255)).toBeCloseTo(1.2, 1); // a crowd at one price: no outlier
    expect(gapToNext([160, 240, 250, 260, 280], 160)).toBeCloseTo(33.3, 1); // stands alone
    expect(gapToNext([300], 300)).toBeNull();
    expect(gapToNext(undefined, 10)).toBeNull();
  });
});

describe('re-matching stored listings', () => {
  const stored = async () => (await db.execute<{ card_id: string | null }>(sql`
    select card_id from listing where external_id = 'hist-test-mid'`)).rows[0]!.card_id;
  // the same listing, now judged as another Pokémon's card (no candidate matches)
  const unmatched = processListing(raw('mid', 'Histozard 4/102 Base Set Holo NM', 104.5), []);

  it('another search that does not recognise it keeps the old confident match', async () => {
    await saveListings(db, [unmatched], []);
    expect(await stored()).toBe(cardId);
  });

  it('a new search for the same card drops a match the current rules reject', async () => {
    await saveListings(db, [unmatched], [cardId]);
    expect(await stored()).toBeNull();
  });
});
