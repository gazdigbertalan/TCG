/** Integration tests (real Postgres) for listing refresh + query, with a fake marketplace. */
import type { ListingQuery, ListingSource, RawListing } from '@tcg/connectors';
import { card, cardSet, createDb, game, referencePrice, sql } from '@tcg/db';
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cardQuery, getCardListings, refreshCardListings } from './listings.js';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });
const { db, pool } = createDb();

let calls: ListingQuery[] = [];
let price = 100;
const raw = (id: string, title: string, conditionId = '2750', extra: Partial<RawListing> = {}): RawListing => ({
  marketplaceId: 'ebay_us', externalId: `svc-test-${id}`, title, url: `https://example.test/${id}`, imageUrl: null,
  price, currency: 'USD', shipping: 10, shippingCurrency: 'USD', listingType: 'fixed', seller: 's', sellerFeedbackPct: 99,
  itemCountry: 'US', conditionId, condition: null, endsAt: null, raw: {}, ...extra,
});
const fake: ListingSource = {
  id: 'svc-test',
  async search(q) {
    calls.push(q);
    return [
      raw('a', 'Testazard 4/102 Base Set Holo PSA 9 MINT'),
      raw('b', 'Testazard 4/102 Base Set PSA 10 READY', '4000', { price: 50 }),
      raw('c', 'Testazard 4/102 Base Set BGS 8.5'),
      raw('d', 'Testazard 4/102 Japanese PSA 8'),
      raw('e', 'Testazard 4/102 lot of 3 cards'),
      raw('f', 'Testazard 4/130 Base Set 2 PSA 9'),
      raw('g', 'Testazard 4/102 PSA graded'),
    ];
  },
};
const cfg = { source: fake, marketplaces: ['ebay_us' as const], deliveryCountry: 'HU', maxAgeMinutes: 15, maxPages: 1, scanMaxPages: 1, dailyCallLimit: 0, landed: { dutyPct: 0, clearanceFeeEur: 10, iossLimitEur: 150 } };
let cardId = '';
let card2Id = '';

const cleanup = async () => {
  await db.execute(sql`delete from listing where external_id like 'svc-test-%'`);
  await db.execute(sql`delete from listing_fetch where source = 'svc-test'`);
  await db.execute(sql`delete from card_set where catalog_key like 'svc-test:%'`);
};

beforeAll(async () => {
  await cleanup();
  await db.insert(game).values({ id: 'pokemon', name: 'Pokémon TCG' }).onConflictDoNothing();
  const [s1] = await db.insert(cardSet).values({ gameId: 'pokemon', catalogKey: 'svc-test:base', code: 'x', name: 'Base Set', officialCount: 102 }).returning();
  const [s2] = await db.insert(cardSet).values({ gameId: 'pokemon', catalogKey: 'svc-test:base2', code: 'y', name: 'Base Set 2', officialCount: 130 }).returning();
  const rows = await db.insert(card).values([
    { gameId: 'pokemon', setId: s1!.id, catalogKey: 'svc-test:base-4', name: 'Testazard', nameNormalized: 'testazard', number: '4', numberNormalized: '4' },
    { gameId: 'pokemon', setId: s2!.id, catalogKey: 'svc-test:base2-4', name: 'Testazard', nameNormalized: 'testazard', number: '4', numberNormalized: '4' },
  ]).returning();
  cardId = rows[0]!.id;
  card2Id = rows[1]!.id;
});
afterAll(async () => { await cleanup(); await pool.end(); });

describe('cardQuery', () => {
  it('builds marketplace keywords', () => {
    expect(cardQuery({ name: 'Charizard', number: '4', setOfficialCount: 102 })).toBe('Charizard 4/102');
    expect(cardQuery({ name: 'Pikachu', number: '025', setOfficialCount: 165 })).toBe('Pikachu 025/165');
    expect(cardQuery({ name: 'Umbreon VMAX', number: 'TG23', setOfficialCount: 30 })).toBe('Umbreon VMAX TG23');
    expect(cardQuery({ name: 'Charizard δ', number: '4', setOfficialCount: 100 })).toBe('Charizard 4/100');
    expect(cardQuery({ name: 'Charizard', number: 'CC002', setOfficialCount: 25, setName: 'Celebrations Classic Collection' })).toBe('Charizard Celebrations Classic Collection');
  });
});

describe('refreshCardListings + getCardListings', () => {
  it('fetches, grades, matches and filters', async () => {
    const res = await refreshCardListings(db, cfg, cardId);
    expect(res).toEqual([{ marketplace: 'ebay_us', fetched: 7, matched: 5, cached: false, calls: 1, available: null }]);
    expect(calls[0]).toMatchObject({ q: 'Testazard 4/102', marketplace: 'ebay_us', deliveryCountry: 'HU' });

    const all = await getCardListings(db, cardId);
    // a (PSA 9), b (raw bait), c (BGS 8.5), g (graded unknown); NOT d (Japanese), e (lot), f (other set)
    expect(all.map((l) => l.title).sort()).toEqual([
      'Testazard 4/102 Base Set BGS 8.5',
      'Testazard 4/102 Base Set Holo PSA 9 MINT',
      'Testazard 4/102 Base Set PSA 10 READY',
      'Testazard 4/102 PSA graded',
    ]);
    expect(all[0]!.price).toBe(50); // cheapest first
    expect(all[0]!.total).toBe(60);

    const other = await getCardListings(db, card2Id);
    expect(other.map((l) => l.title)).toEqual(['Testazard 4/130 Base Set 2 PSA 9']);
  });

  it('filters by grading', async () => {
    const graded = await getCardListings(db, cardId, { grading: 'graded' });
    expect(graded.map((l) => l.gradeKey).sort()).toEqual(['BGS:8.5', 'PSA:9']);
    const psa = await getCardListings(db, cardId, { graders: ['PSA'], minGrade: 9 });
    expect(psa.map((l) => l.gradeKey)).toEqual(['PSA:9']);
    const raw = await getCardListings(db, cardId, { grading: 'raw' });
    expect(raw.map((l) => l.gradeKey)).toEqual(['raw']);
  });

  it('serves from cache, then records price changes', async () => {
    calls = [];
    const cached = await refreshCardListings(db, cfg, cardId);
    expect(cached![0]!.cached).toBe(true);
    expect(calls).toHaveLength(0);

    price = 90;
    await refreshCardListings(db, cfg, cardId, { force: true });
    const snaps = await db.execute<{ n: number }>(sql`
      select count(*)::int as n from listing_price_snapshot s join listing l on l.id = s.listing_id
      where l.external_id = 'svc-test-a'`);
    expect(snaps.rows[0]!.n).toBe(2);
    const a = (await getCardListings(db, cardId, { graders: ['PSA'] }))[0]!;
    expect(a.price).toBe(90);
  });

  it('adds landed cost and deal rating against the reference for the same grade', async () => {
    await db.insert(referencePrice).values([
      { cardId, variant: 'holo', gradeKey: 'raw', source: 'cardmarket', priceType: 'trend', value: '50', currency: 'EUR', asOfDate: '2026-12-01' },
      { cardId, variant: 'normal', gradeKey: 'G:9', source: 'pricecharting', priceType: 'sold_median', value: '120', currency: 'EUR', asOfDate: '2026-12-01' },
    ]);
    const rates = { EUR: 1, USD: 1.25, HUF: 400 };
    const items = await getCardListings(db, cardId, { displayCurrency: 'EUR', rates, deliveryCountry: 'HU', sort: 'deal' });
    const psa9 = items.find((l) => l.gradeKey === 'PSA:9')!;
    // the item price without postage: 90 USD = 72 EUR vs any-grader grade 9 at 120 EUR
    expect(psa9.deal).toMatchObject({ label: 'underpriced', diffPct: -40, reference: { source: 'pricecharting', gradeKey: 'G:9', displayValue: 120 } });
    // US seller, item under €150 → eBay adds 27% VAT at checkout
    expect(psa9.landed).toMatchObject({ regime: 'ioss', vatRate: 27, vat: 21.6, total: 101.6 });
    const raw = items.find((l) => l.gradeKey === 'raw')!;
    // the item price without postage: 50 USD = 40 EUR vs Cardmarket trend 50 EUR
    expect(raw.deal).toMatchObject({ label: 'underpriced', diffPct: -20, reference: { source: 'cardmarket' } });
    // no reference for BGS 8.5, too few asks for a median; unknown grade is never rated
    expect(items.find((l) => l.gradeKey === 'BGS:8.5')!.deal).toBeNull();
    expect(items.find((l) => l.gradeKey === 'unknown')!.deal).toBeNull();
    expect(items[0]!.gradeKey).toBe('PSA:9'); // best deal first
  });

  it('shows an item found through several eBay sites once', async () => {
    const multi: ListingSource = {
      id: 'svc-test',
      async search(q) {
        return [raw('multi', 'Testazard 4/102 Base Set PSA 7', '2750', { marketplaceId: q.marketplace, price: 70 })];
      },
    };
    await refreshCardListings(db, { ...cfg, source: multi, marketplaces: ['ebay_us', 'ebay_de'] }, cardId, { force: true });
    const rows = await db.execute<{ n: number }>(sql`select count(*)::int as n from listing where external_id = 'svc-test-multi'`);
    expect(rows.rows[0]!.n).toBe(2);
    const items = await getCardListings(db, cardId, { graders: ['PSA'], minGrade: 7, maxGrade: 7 });
    expect(items.map((l) => l.externalId)).toEqual(['svc-test-multi']);
  });

  it('rates an auction only when it ends soon, never ranks it first, and can leave auctions out', async () => {
    const h = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();
    const auctions: ListingSource = {
      id: 'svc-test',
      async search() {
        return [
          raw('auc-late', 'Testazard 4/102 Base Set Holo', '4000', { price: 5, listingType: 'auction', endsAt: h(72) }),
          raw('auc-soon', 'Testazard 4/102 Base Set Holo', '4000', { price: 8, listingType: 'auction', endsAt: h(1) }),
          raw('bin', 'Testazard 4/102 Base Set Holo', '4000', { price: 30 }),
        ];
      },
    };
    await refreshCardListings(db, { ...cfg, source: auctions }, cardId, { force: true });
    const rates = { EUR: 1, USD: 1.25, HUF: 400 };
    const items = await getCardListings(db, cardId, { grading: 'raw', displayCurrency: 'EUR', rates, sort: 'deal' });
    const byId = (id: string) => items.find((l) => l.externalId === `svc-test-${id}`)!;
    // 3 days left: the bid of 5 + 10 USD says nothing yet
    expect(byId('auc-late').deal).toBeNull();
    // 1 hour left: 8 + 10 USD = 14.4 EUR vs 50 EUR trend
    expect(byId('auc-soon').deal).toMatchObject({ label: 'underpriced', diffPct: -87, suspicious: true });
    // 30 + 10 USD = 32 EUR (−36%) leads although the ending auction is further under market
    expect(items[0]!.externalId).toBe('svc-test-bin');
    const buyNow = await getCardListings(db, cardId, { grading: 'raw', type: 'buyNow' });
    expect(buyNow.some((l) => l.listingType === 'auction')).toBe(false);
    expect(buyNow.length).toBeGreaterThan(0);
    const ending = await getCardListings(db, cardId, { grading: 'raw', type: 'auction', sort: 'ending' });
    expect(ending.map((l) => l.externalId)).toEqual(['svc-test-auc-soon', 'svc-test-auc-late']);
  });
});

describe('deal labels switch', () => {
  it('is off in production unless DEAL_LABELS=on', async () => {
    const { dealLabelsOn } = await import('./listings.js');
    expect(dealLabelsOn({} as NodeJS.ProcessEnv)).toBe(false);
    expect(dealLabelsOn({ DEAL_LABELS: 'on' } as NodeJS.ProcessEnv)).toBe(true);
    expect(dealLabelsOn({ DEAL_LABELS: 'off', VITEST: 'true' } as NodeJS.ProcessEnv)).toBe(false);
  });
});
