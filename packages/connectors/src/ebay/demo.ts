import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { MARKETPLACES, type ListingQuery, type ListingSource, type MarketplaceId, type RawListing } from '../types.js';
import { mapItemSummary, type EbayItemSummary, type EbaySearchResponse } from './mapper.js';
import { EBAY_CONDITION } from './source.js';

interface DemoFile {
  queries: Record<string, string[]>;
  responses: Record<string, Record<string, EbaySearchResponse>>;
}

/**
 * Offline stand-in for the eBay Browse API, used when no eBay keys are configured.
 * Every listing is marked demo: true and the app shows a DEMO banner.
 *
 * - A few popular cards have hand-written listings (fixtures/demo-listings.json).
 * - Any other card query with a number ("Gengar 94/165") gets generated listings: raw and graded
 *   copies at plausible, deterministic prices, so every card page can be tried before going live.
 */
export class DemoListingSource implements ListingSource {
  readonly id = 'ebay-demo';
  private data: DemoFile;

  constructor() {
    this.data = JSON.parse(readFileSync(new URL('./fixtures/demo-listings.json', import.meta.url), 'utf8')) as DemoFile;
  }

  async search(q: ListingQuery): Promise<RawListing[]> {
    if (q.sealed) {
      return generateDemoSealed(q.q, q.marketplace).slice(0, q.limit ?? 100)
        .map((it) => mapItemSummary(q.marketplace, it))
        .filter((x): x is RawListing => x !== null)
        .map((x) => ({ ...x, demo: true }));
    }
    const words = q.q.toLowerCase();
    const hasNumber = /\d/.test(words);
    const fixtures = Object.entries(this.data.queries);
    // exact fixture (name + number), else generated for numbered queries, else a name-only fixture
    const key = fixtures.find(([, kws]) => kws.every((k) => words.includes(k)))?.[0]
      ?? (hasNumber ? undefined : fixtures.find(([, kws]) => words.includes(kws[0]!))?.[0]);
    const items = key
      ? this.data.responses[key]?.[q.marketplace]?.itemSummaries ?? []
      : hasNumber ? generateDemoItems(q.q, q.marketplace, q.rawPriceHintEur) : [];
    return items
      .filter((it) => q.graded === undefined || (it.conditionId === EBAY_CONDITION.graded) === q.graded)
      .slice(0, q.limit ?? 100)
      .map((it) => mapItemSummary(q.marketplace, it))
      .filter((x): x is RawListing => x !== null)
      .map((x) => ({ ...x, demo: true }));
  }
}

// ───────────── generated demo listings ─────────────

/** Deterministic PRNG (mulberry32) seeded from a string. */
function rng(seed: string) {
  let a = createHash('sha1').update(seed).digest().readUInt32LE(0);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EUR_TO: Record<string, number> = { EUR: 1, USD: 1.08, GBP: 0.85 };
const SHIPPING_EUR: Record<string, [number, number]> = { US: [4, 22], GB: [3, 14] };
const DOMAIN: Record<MarketplaceId, string> = {
  ebay_us: 'ebay.com', ebay_gb: 'ebay.co.uk', ebay_de: 'ebay.de', ebay_fr: 'ebay.fr', ebay_it: 'ebay.it', ebay_es: 'ebay.es', ebay_nl: 'ebay.nl',
};
/** How many listings each site gets (EU sites are smaller). */
const COUNT: Record<MarketplaceId, [number, number]> = {
  ebay_us: [3, 6], ebay_gb: [2, 4], ebay_de: [2, 4], ebay_fr: [0, 2], ebay_it: [0, 2], ebay_es: [0, 1], ebay_nl: [0, 1],
};

/** Copies a seller could list, with a price multiple of a Near Mint raw copy. */
const PROFILES: { title: string; graded: boolean; mult: number }[] = [
  { title: 'Near Mint NM', graded: false, mult: 1 },
  { title: 'NM/M Pack Fresh', graded: false, mult: 1.1 },
  { title: 'Lightly Played LP', graded: false, mult: 0.75 },
  { title: 'Played', graded: false, mult: 0.5 },
  { title: 'PSA 10 GEM MINT', graded: true, mult: 6 },
  { title: 'PSA 9 MINT', graded: true, mult: 2.4 },
  { title: 'PSA 8 NM-MT', graded: true, mult: 1.6 },
  { title: 'BGS 9.5 GEM MINT', graded: true, mult: 3.2 },
  { title: 'CGC 9.5 MINT+', graded: true, mult: 2.2 },
  { title: 'CGC 10 PRISTINE', graded: true, mult: 7 },
  { title: 'SGC 10 GEM MINT', graded: true, mult: 4.5 },
];

export function generateDemoItems(query: string, marketplace: MarketplaceId, rawPriceHintEur?: number): EbayItemSummary[] {
  const m = MARKETPLACES[marketplace];
  // The card's "true" raw value is the same on every site; listings vary around it
  const card = rng(query.toLowerCase());
  const guess = Math.exp(Math.log(1.5) + card() * Math.log(250 / 1.5)); // €1.50 – €250, log-uniform
  const rawEur = rawPriceHintEur && rawPriceHintEur > 0 ? rawPriceHintEur : guess;
  const r = rng(`${query.toLowerCase()}|${marketplace}`);
  const [lo, hi] = COUNT[marketplace];
  const n = lo + Math.floor(r() * (hi - lo + 1));
  const items: EbayItemSummary[] = [];
  for (let i = 0; i < n; i++) {
    const p = PROFILES[Math.floor(r() * PROFILES.length)]!;
    // mostly ±25 %, sometimes a real bargain or a hopeful ask
    const noise = r() < 0.12 ? 0.42 + r() * 0.2 : r() < 0.15 ? 1.4 + r() * 0.5 : 0.8 + r() * 0.45;
    const eur = Math.max(0.99, rawEur * p.mult * noise + (p.graded ? 18 : 0));
    const fx = EUR_TO[m.currency] ?? 1;
    const [sLo, sHi] = SHIPPING_EUR[m.country] ?? [2, 12];
    const shipEur = r() < 0.15 ? 0 : sLo + r() * (sHi - sLo);
    const auction = r() < 0.2;
    const title = `${query} ${r() < 0.5 ? 'Pokemon TCG ' : ''}${p.title}`;
    const money = (v: number) => ({ value: (Math.round(v * fx * 100) / 100).toFixed(2), currency: m.currency });
    items.push({
      itemId: `v1|demo-gen-${createHash('sha1').update(`${query}|${marketplace}|${i}`).digest('hex').slice(0, 12)}|0`,
      title,
      price: money(eur),
      ...(auction ? { currentBidPrice: money(eur * 0.8) } : {}),
      itemWebUrl: `https://www.${DOMAIN[marketplace]}/sch/i.html?_nkw=${encodeURIComponent(title)}`,
      seller: { username: `demo_seller_${Math.floor(r() * 90) + 10}`, feedbackPercentage: (97 + r() * 3).toFixed(1), feedbackScore: Math.floor(r() * 5000) },
      condition: p.graded ? 'Graded' : 'Ungraded',
      conditionId: p.graded ? EBAY_CONDITION.graded : EBAY_CONDITION.ungraded,
      buyingOptions: auction ? ['AUCTION'] : r() < 0.25 ? ['FIXED_PRICE', 'BEST_OFFER'] : ['FIXED_PRICE'],
      itemLocation: { country: m.country },
      shippingOptions: [{ shippingCostType: 'FIXED', shippingCost: money(shipEur) }],
      ...(auction ? { itemEndDate: new Date(Date.now() + (2 + r() * 120) * 3_600_000).toISOString() } : {}),
    });
  }
  return items;
}

// ───────────── generated sealed demo listings ─────────────

/** Typical EUR price of each product kind (a set's popularity moves it ×0.7 – ×2.5). */
const SEALED_BASE_EUR: [RegExp, number][] = [
  [/booster box/, 150], [/elite trainer box/, 55], [/booster bundle/, 32], [/booster pack/, 5.5],
];
/** How sellers word a product, plus decoys the app must ignore. */
const SEALED_TITLES = [
  (p: string) => `${p} Factory Sealed`,
  (p: string) => `Pokemon TCG ${p} - Brand New Sealed English`,
  (p: string) => `${p} NEW SEALED`,
  (p: string) => `${p} Sealed English In Hand`,
  (p: string) => `${p} EMPTY box only no cards`,
  (p: string) => `2x ${p} Sealed`,
];

export function generateDemoSealed(query: string, marketplace: MarketplaceId): EbayItemSummary[] {
  const m = MARKETPLACES[marketplace];
  const q = query.toLowerCase();
  const product = query.replace(/^pokemon /i, '').replace(/\b\w/g, (c) => c.toUpperCase());
  const base = SEALED_BASE_EUR.find(([re]) => re.test(q))?.[1] ?? 30;
  const popularity = 0.7 + rng(q)() * 1.8;
  const r = rng(`${q}|${marketplace}`);
  const [lo, hi] = COUNT[marketplace];
  const n = lo + 2 + Math.floor(r() * (hi - lo + 2));
  const items: EbayItemSummary[] = [];
  for (let i = 0; i < n; i++) {
    const t = Math.floor(r() * SEALED_TITLES.length);
    const title = SEALED_TITLES[t]!(product);
    const decoy = t === 4 ? 0.15 : t === 5 ? 2 : 1;
    const noise = r() < 0.1 ? 0.6 + r() * 0.1 : r() < 0.15 ? 1.3 + r() * 0.4 : 0.9 + r() * 0.25;
    const eur = Math.max(2.5, base * popularity * noise * decoy);
    const fx = EUR_TO[m.currency] ?? 1;
    const [sLo, sHi] = SHIPPING_EUR[m.country] ?? [4, 14];
    const shipEur = sLo + r() * (sHi - sLo);
    const auction = r() < 0.12;
    const money = (v: number) => ({ value: (Math.round(v * fx * 100) / 100).toFixed(2), currency: m.currency });
    items.push({
      itemId: `v1|demo-sealed-${createHash('sha1').update(`${q}|${marketplace}|${i}`).digest('hex').slice(0, 12)}|0`,
      title,
      price: money(eur),
      ...(auction ? { currentBidPrice: money(eur * 0.8) } : {}),
      itemWebUrl: `https://www.${DOMAIN[marketplace]}/sch/i.html?_nkw=${encodeURIComponent(title)}`,
      seller: { username: `demo_seller_${Math.floor(r() * 90) + 10}`, feedbackPercentage: (97 + r() * 3).toFixed(1), feedbackScore: Math.floor(r() * 5000) },
      condition: 'New',
      conditionId: '1000',
      buyingOptions: auction ? ['AUCTION'] : ['FIXED_PRICE'],
      itemLocation: { country: m.country },
      shippingOptions: [{ shippingCostType: 'FIXED', shippingCost: money(shipEur) }],
      ...(auction ? { itemEndDate: new Date(Date.now() + (2 + r() * 120) * 3_600_000).toISOString() } : {}),
    });
  }
  return items;
}
