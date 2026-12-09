import { createHash } from 'node:crypto';
import {
  classifyListing, convert, isUnknownGrade, roundMoney, type FxRates, matchListing, normalizeName, titleSetNames, parseGrading,
  type GradingAspects, type MatchCandidate, landedCost, type LandedConfig, type LandedCost, rateDeal, rawCondition, printingGroup, slabGroup, MIN_RAW_REFERENCE_EUR, type DealLabel,
} from '@tcg/core';
import { askMedians, loadReferences, pickReference, type MarketReference } from './reference.js';
import { callsLast24h, recordCalls } from './usage.js';
import type { ListingSource, MarketplaceId, RawListing } from '@tcg/connectors';
import { listing, listingFetch, listingPriceSnapshot, sql, type Db } from '@tcg/db';
import type { ListingsConfig } from './config.js';

/** Minimum matcher confidence to attach a listing to a catalog card. */
export const MATCH_THRESHOLD = 0.7;

/** at or below this difference a listing is "suspiciously cheap" rather than a deal */
export const SUSPICIOUS_PCT = -70;
/** a median of fewer asks than this is shown as a rough guide */
export const THIN_SAMPLE = 10;

export interface CardRow {
  id: string;
  name: string;
  nameNormalized: string;
  number: string;
  numberNormalized: string;
  setName: string;
  setOfficialCount: number | null;
  ptcgoCode: string | null;
  releaseYear?: number | null;
}

const yearOf = (d: unknown) => (d instanceof Date ? d.getFullYear() : d ? Number(String(d).slice(0, 4)) || null : null);

export async function loadCard(db: Db, cardId: string): Promise<CardRow | null> {
  const r = await db.execute<Record<string, unknown>>(sql`
    select c.id, c.name, c.name_normalized, c.number, c.number_normalized, s.name as set_name, s.official_count, s.ptcgo_code, s.release_date
    from card c join card_set s on s.id = c.set_id where c.id = ${cardId}`);
  const row = r.rows[0];
  return row ? {
    id: row.id as string, name: row.name as string, nameNormalized: row.name_normalized as string,
    number: row.number as string, numberNormalized: row.number_normalized as string,
    setName: row.set_name as string, setOfficialCount: (row.official_count as number) ?? null, ptcgoCode: (row.ptcgo_code as string) ?? null,
    releaseYear: yearOf(row.release_date),
  } : null;
}

/**
 * Marketplace keywords for a card. Sellers write "4/102", "025/165" or "TG23/TG30",
 * so name + printed number + set size is the most precise single query.
 */
export function cardQuery(c: Pick<CardRow, 'name' | 'number' | 'setOfficialCount'> & { setName?: string }): string {
  const name = c.name.replace(/[δ★☆]/g, ' ').replace(/\s+/g, ' ').trim();
  // Classic Collection reprints: sellers write the original's number, so search by the set's name
  if (c.setName && /classic collection/i.test(c.setName)) return `${name} ${c.setName}`;
  // lettered cards ("Mew G" of 30th Celebration): sellers write "G/RGB" or the colour, never "G/128"
  if (c.setName && /^[a-z]$/i.test(c.number)) return `${name} ${c.setName}`;
  const numeric = /^\d+$/.test(c.number);
  if (numeric && c.setOfficialCount) return `${name} ${c.number}/${String(c.setOfficialCount).padStart(c.number.length, '0')}`;
  return `${name} ${c.number}`;
}

/** Catalog cards that could be meant by a listing for `name` (same base name: "Charizard" → Charizard, Dark Charizard, Charizard ex …). */
export async function loadCandidates(db: Db, name: string, limit = 400): Promise<MatchCandidate[]> {
  const n = normalizeName(name).replace(/[%_]/g, '');
  const r = await db.execute<Record<string, unknown>>(sql`
    select c.id, c.name, c.number_normalized, c.rarity, s.name as set_name, s.official_count, s.ptcgo_code, s.release_date
    from card c join card_set s on s.id = c.set_id
    where c.name_normalized like ${'%' + n + '%'} and c.language = 'en'
    order by (c.name_normalized = ${n}) desc, s.release_date desc nulls last
    limit ${limit}`);
  return r.rows.map((row) => ({
    id: row.id as string, name: row.name as string, numberNormalized: row.number_normalized as string,
    setName: row.set_name as string, setOfficialCount: (row.official_count as number) ?? null, ptcgoCode: (row.ptcgo_code as string) ?? null,
    releaseYear: yearOf(row.release_date), rarity: (row.rarity as string) ?? null,
  }));
}

let setNamesCache: { at: number; names: string[] } | null = null;
/** Catalog set names for the matcher's "names another set" check, cached for an hour. */
export async function loadSetNames(db: Db): Promise<string[]> {
  if (setNamesCache && Date.now() - setNamesCache.at < 3_600_000) return setNamesCache.names;
  const r = await db.execute<{ name: string }>(sql`select distinct name from card_set`);
  setNamesCache = { at: Date.now(), names: titleSetNames(r.rows.map((x) => x.name)) };
  return setNamesCache.names;
}

export interface ProcessedListing {
  raw: RawListing;
  cardId: string | null;
  /** Sealed product the listing is for (sealed searches only) */
  productId?: string | null;
  matchConfidence: number;
  grader: string | null;
  grade: number | null;
  gradeKey: string;
  gradeConfidence: number;
  certNo: string | null;
  language: string;
  exclusion: string | null;
}

/** Pure step: grading + single-card filter + language + catalog match. */
export function processListing(raw: RawListing, candidates: MatchCandidate[], aspects: GradingAspects = {}, setNames: string[] = []): ProcessedListing {
  const cls = classifyListing(raw.title);
  const g = parseGrading(raw.title, { conditionId: raw.conditionId, ...aspects });
  const m = matchListing(raw.title, candidates, { setNames });
  const usable = cls.isSingle && cls.language === 'en' && m.confidence >= MATCH_THRESHOLD;
  return {
    raw,
    cardId: usable ? m.candidate!.id : null,
    matchConfidence: m.confidence,
    grader: g.grader,
    grade: g.grade,
    gradeKey: isUnknownGrade(g) ? 'unknown' : g.gradeKey,
    gradeConfidence: g.confidence,
    certNo: g.certNo,
    language: cls.language,
    exclusion: cls.exclusion,
  };
}

/**
 * eBay seller usernames are eBay user data: we never store them (no account-deletion duties).
 * A one-way key still lets us group one seller's listings (seller bundles) without knowing who it is.
 */
export const sellerKey = (username: string | null | undefined) =>
  username ? `h:${createHash('sha256').update(username.toLowerCase()).digest('hex').slice(0, 16)}` : null;

function listingValues(p: ProcessedListing) {
  const r = p.raw;
  const values = {
    marketplaceId: r.marketplaceId,
    externalId: r.externalId,
    cardId: p.cardId,
    productId: p.productId ?? null,
    matchConfidence: p.matchConfidence,
    title: r.title,
    url: r.url,
    imageUrl: r.imageUrl,
    seller: sellerKey(r.seller),
    sellerFeedbackPct: r.sellerFeedbackPct,
    itemCountry: r.itemCountry,
    conditionRaw: r.condition,
    grader: p.grader,
    grade: p.grade != null ? String(p.grade) : null,
    certNo: p.certNo,
    gradeKey: p.gradeKey,
    gradeConfidence: p.gradeConfidence,
    language: p.language,
    exclusion: p.exclusion,
    demo: !!r.demo,
    price: r.price.toFixed(2),
    shipping: r.shipping != null ? r.shipping.toFixed(2) : null,
    currency: r.currency,
    listingType: r.listingType,
    endsAt: r.endsAt ? new Date(r.endsAt) : null,
    // the marketplace's full payload is not kept: nothing reads it, and it was most of the table's size
    rawPayload: null,
  };
  return values;
}

/**
 * Upsert listings in a few batched statements: one result page can hold 200 listings, and one
 * round trip per row made a card page wait minutes on a remote database.
 */
/**
 * `searched`: the cards this search was for. A listing they no longer match loses its old match
 * (matching rules improve); a listing found by another search keeps a confident match it had.
 */
export async function saveListings(db: Db, items: ProcessedListing[], searched: string[] = [], searchedProducts: string[] = []) {
  // one row per listing: ON CONFLICT cannot touch the same row twice in one statement
  const unique = new Map<string, ReturnType<typeof listingValues>>();
  for (const p of items) {
    const v = listingValues(p);
    unique.set(`${v.marketplaceId}|${v.externalId}`, v);
  }
  const rows = [...unique.values()];
  const col = (k: keyof typeof listing._.columns) => sql.raw(`excluded.${listing[k].name}`);
  const set = Object.fromEntries(
    (Object.keys(rows[0] ?? {}) as (keyof typeof listing._.columns)[])
      .filter((k) => k !== 'marketplaceId' && k !== 'externalId')
      .map((k) => [k, col(k)]),
  );
  const searchedIds = searched.length ? sql`array[${sql.join(searched.map((id) => sql`${id}`), sql`, `)}]::uuid[]` : sql`array[]::uuid[]`;
  const keepOld = sql`excluded.card_id is null and ${listing.matchConfidence} >= ${MATCH_THRESHOLD} and ${listing.cardId} <> all(${searchedIds})`;
  // same for sealed products: a card search never unlinks an ETB found by its product search
  const productIds = searchedProducts.length ? sql`array[${sql.join(searchedProducts.map((id) => sql`${id}`), sql`, `)}]::uuid[]` : sql`array[]::uuid[]`;
  const keepProduct = sql`excluded.product_id is null and ${listing.productId} is not null and ${listing.productId} <> all(${productIds})`;
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const saved = await db.insert(listing).values(chunk).onConflictDoUpdate({
      target: [listing.marketplaceId, listing.externalId],
      set: {
        ...set,
        // keep an existing confident match if this pass was less sure (e.g. other search query)
        cardId: sql`case when ${keepOld} then ${listing.cardId} else excluded.card_id end`,
        matchConfidence: sql`case when ${keepOld} then ${listing.matchConfidence} else excluded.match_confidence end`,
        productId: sql`case when ${keepProduct} then ${listing.productId} else excluded.product_id end`,
        lastSeenAt: sql`now()`,
        endedAt: null,
      },
    }).returning({ id: listing.id, price: listing.price, shipping: listing.shipping, currency: listing.currency });
    if (!saved.length) continue;

    // price history: first sighting and every price/shipping change
    const vals = sql.join(saved.map((r) => sql`(${r.id}::uuid, ${r.price}::numeric, ${r.shipping}::numeric, ${r.currency}::char(3))`), sql`, `);
    await db.execute(sql`
      insert into ${listingPriceSnapshot} (listing_id, observed_at, price, shipping, currency)
      select v.id, now(), v.price, v.shipping, v.currency from (values ${vals}) as v(id, price, shipping, currency)
      where not exists (
        select 1 from (
          select s.price, s.shipping from ${listingPriceSnapshot} s where s.listing_id = v.id order by s.observed_at desc limit 1
        ) last where last.price = v.price and last.shipping is not distinct from v.shipping
      )`);
  }
}

const inflight = new Map<string, Promise<void>>();
const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 20);

export interface RefreshOptions {
  force?: boolean;
  rawPriceHintEur?: number;
  /** Search sealed products: eBay category, processing and the products this search was for */
  sealed?: 'packs' | 'boxes';
  processSealed?: (raw: RawListing) => ProcessedListing;
  searchedProducts?: string[];
  /** result pages to read per marketplace (default: cfg.maxPages) */
  maxPages?: number;
}

export interface RefreshResult {
  marketplace: MarketplaceId; fetched: number; matched: number; cached: boolean; error?: string;
  /** marketplace calls made, and how many listings the marketplace has for the query in all */
  calls?: number; available?: number | null;
}

/**
 * Fetch `q` from every marketplace whose cached result is stale, process and store the listings.
 * Concurrent calls for the same query share one marketplace request.
 */
export async function refreshQuery(
  db: Db, cfg: ListingsConfig, q: string, candidates: MatchCandidate[], opts: RefreshOptions = {},
): Promise<RefreshResult[]> {
  const source: ListingSource = cfg.source;
  const queryHash = hash(`${source.id}|${q.toLowerCase()}|${cfg.deliveryCountry}${opts.sealed ? `|sealed:${opts.sealed}` : ''}`);
  const fresh = await db.execute<{ marketplace_id: string }>(sql`
    select marketplace_id from ${listingFetch}
    where query_hash = ${queryHash} and error is null
      and fetched_at > now() - make_interval(mins => ${cfg.maxAgeMinutes})`);
  const freshSet = new Set(fresh.rows.map((r) => r.marketplace_id));
  // the daily eBay call limit: stop fetching (stored listings still show), and read one page each when close to it
  let maxPages = opts.maxPages ?? cfg.maxPages;
  if (source.id === 'ebay' && cfg.dailyCallLimit > 0) {
    const used = await callsLast24h(db, source.id);
    if (used >= cfg.dailyCallLimit) {
      return cfg.marketplaces.map((marketplace) => ({ marketplace, fetched: 0, matched: 0, cached: true, error: 'daily eBay call limit reached', calls: 0 }));
    }
    if (used >= cfg.dailyCallLimit * 0.9) maxPages = 1;
  }

  return Promise.all(cfg.marketplaces.map(async (marketplace): Promise<RefreshResult> => {
    if (!opts.force && freshSet.has(marketplace)) return { marketplace, fetched: 0, matched: 0, cached: true };
    const key = `${queryHash}|${marketplace}`;
    let result: RefreshResult = { marketplace, fetched: 0, matched: 0, cached: false };
    const stats = { calls: 0, total: null as number | null };
    const run = async () => {
      let error: string | null = null;
      let count = 0;
      try {
        const raws = await source.search({
          marketplace, q, limit: 200, deliveryCountry: cfg.deliveryCountry, rawPriceHintEur: opts.rawPriceHintEur, sealed: opts.sealed,
          maxPages, stats,
        });
        let processed: ProcessedListing[];
        if (opts.sealed) {
          processed = raws.map(opts.processSealed!);
          await saveListings(db, processed, [], opts.searchedProducts ?? []);
        } else {
          const setNames = await loadSetNames(db);
          processed = raws.map((r) => processListing(r, candidates, {}, setNames));
          await saveListings(db, processed, candidates.map((c) => c.id));
        }
        count = raws.length;
        result = { marketplace, fetched: raws.length, matched: processed.filter((p) => p.cardId || p.productId).length, cached: false, calls: Math.max(1, stats.calls), available: stats.total };
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
        result = { marketplace, fetched: 0, matched: 0, cached: false, error, calls: Math.max(1, stats.calls) };
      }
      if (source.id === 'ebay') await recordCalls(db, source.id, Math.max(1, stats.calls)).catch(() => {});
      await db.insert(listingFetch).values({ queryHash, marketplaceId: marketplace, query: q, source: source.id, resultCount: count, error })
        .onConflictDoUpdate({ target: [listingFetch.queryHash, listingFetch.marketplaceId], set: { fetchedAt: sql`now()`, resultCount: count, error, source: source.id } });
    };
    const existing = inflight.get(key);
    if (existing) { await existing; return { marketplace, fetched: 0, matched: 0, cached: true }; }
    const p = run().finally(() => inflight.delete(key));
    inflight.set(key, p);
    await p;
    return result;
  }));
}

export async function refreshCardListings(db: Db, cfg: ListingsConfig, cardId: string, opts: { force?: boolean; maxPages?: number } = {}) {
  const card = await loadCard(db, cardId);
  if (!card) return null;
  const candidates = await loadCandidates(db, card.name);
  if (!candidates.some((c) => c.id === card.id)) {
    candidates.unshift({ id: card.id, name: card.name, numberNormalized: card.numberNormalized, setName: card.setName, setOfficialCount: card.setOfficialCount, ptcgoCode: card.ptcgoCode, releaseYear: card.releaseYear });
  }
  // demo mode prices generated listings around the card's real market price
  let rawPriceHintEur: number | undefined;
  if (cfg.source.id === 'ebay-demo') {
    const ref = pickReference((await loadReferences(db, [card.id])).get(card.id) ?? [], 'raw');
    if (ref?.currency === 'EUR') rawPriceHintEur = ref.value;
  }
  const res = await refreshQuery(db, cfg, cardQuery(card), candidates, { ...opts, rawPriceHintEur });
  // listings stored earlier were matched by older rules: bring them up to date when the search ran again
  if (res.some((r) => !r.cached)) await rematchStoredListings(db, card, candidates);
  return res;
}

/**
 * Re-run the title rules on a card's stored listings (and on unmatched ones naming it): a search reads at most
 * ~1 000 results per site, so listings beyond that keep the match the rules of their last sighting gave them.
 * Grading from eBay's item specifics is not stored, so a title saying nothing keeps the stored grade.
 */
export async function rematchStoredListings(db: Db, card: CardRow, candidates: MatchCandidate[]) {
  const setNames = await loadSetNames(db);
  const like = `%${card.name.replace(/[%_\\]/g, ' ').trim()}%`;
  const r = await db.execute<{ id: string; title: string; card_id: string | null; match_confidence: number | null; exclusion: string | null; language: string | null;
    grader: string | null; grade: string | null; grade_key: string; grade_confidence: number | null; cert_no: string | null }>(sql`
    select id, title, card_id, match_confidence, exclusion, language, grader, grade, grade_key, grade_confidence, cert_no
    from ${listing}
    where demo = false and product_id is null and ended_at is null and last_seen_at > now() - interval '3 days'
      and (card_id = ${card.id} or (card_id is null and title ilike ${like}))`);
  const changed: string[][] = [];
  for (const row of r.rows) {
    const cls = classifyListing(row.title);
    const m = matchListing(row.title, candidates, { setNames });
    const cardId = cls.isSingle && cls.language === 'en' && m.confidence >= MATCH_THRESHOLD ? m.candidate!.id : null;
    // a stored unmatched listing found by another card's search stays unmatched unless it now lands here
    if (row.card_id == null && cardId !== card.id) continue;
    const g = parseGrading(row.title);
    const keep = g.reason === 'no grading in title' || (row.grade_confidence ?? 0) >= 0.95;
    const grader = keep ? row.grader : g.grader;
    const grade = keep ? row.grade : g.grade != null ? String(g.grade) : null;
    const gradeKey = keep ? row.grade_key : isUnknownGrade(g) ? 'unknown' : g.gradeKey;
    const gradeConf = keep ? row.grade_confidence : g.confidence;
    if (cardId === row.card_id && cls.exclusion === row.exclusion && cls.language === row.language && gradeKey === row.grade_key && grader === row.grader) continue;
    changed.push([row.id, cardId ?? '', String(m.confidence), cls.exclusion ?? '', cls.language, grader ?? '', grade ?? '', gradeKey, String(gradeConf ?? ''), g.certNo ?? row.cert_no ?? '']);
  }
  for (let i = 0; i < changed.length; i += 200) {
    const vals = sql.join(changed.slice(i, i + 200).map((v) => sql`(${sql.join(v.map((x) => sql`${x}`), sql`, `)})`), sql`, `);
    await db.execute(sql`
      update ${listing} l set
        card_id = nullif(v.card_id, '')::uuid, match_confidence = v.conf::double precision, exclusion = nullif(v.exclusion, ''),
        language = v.language, grader = nullif(v.grader, ''), grade = nullif(v.grade, '')::numeric, grade_key = v.grade_key,
        grade_confidence = nullif(v.gconf, '')::double precision, cert_no = nullif(v.cert, '')
      from (values ${vals}) as v(id, card_id, conf, exclusion, language, grader, grade, grade_key, gconf, cert)
      where l.id = v.id::uuid`);
  }
  return changed.length;
}

// ───────────────────────── reading ─────────────────────────

export interface ListingFilters {
  /** 'all' (default) | 'raw' | 'graded' */
  grading?: 'all' | 'raw' | 'graded';
  graders?: string[];
  minGrade?: number;
  maxGrade?: number;
  marketplaces?: string[];
  /** 'buyNow': fixed-price listings only · 'auction': auctions only */
  type?: 'all' | 'buyNow' | 'auction';
  /** only these listings (the ones a median was taken from) */
  listingIds?: string[];
  limit?: number;
  /** Convert prices to this currency (needs FX rates) and sort by the converted total */
  displayCurrency?: string;
  rates?: FxRates;
  /** Buyer's country for the landed-cost estimate (ISO-2), e.g. 'HU' */
  deliveryCountry?: string;
  landed?: LandedConfig;
  /** 'price' (default): cheapest converted total first; 'deal': furthest under market first; 'ending': soonest end first */
  sort?: 'price' | 'deal' | 'ending';
}

export interface DealView {
  label: DealLabel;
  /** -23 = 23 % under the reference */
  diffPct: number;
  reference: MarketReference & { displayValue: number; displayCurrency: string };
  /** 20 = 20 % cheaper than the cheapest other buy-now ask of this card and grade (null: no other ask) */
  gapToNextPct?: number | null;
  /** 70 % or more under the reference: almost always a fake, a copy or a damaged card; shown as a warning, never alerted */
  suspicious?: boolean;
  /** compared with fewer than 10 other asks: a rough guide only, never alerted as a deal */
  thin?: boolean;
}

export interface ListingView {
  id: string;
  marketplace: string;
  /** marketplace item id; eBay ids are global across eBay sites */
  externalId: string;
  title: string;
  url: string;
  imageUrl: string | null;
  price: number;
  shipping: number | null;
  currency: string;
  total: number | null;
  listingType: string;
  grader: string | null;
  grade: number | null;
  gradeKey: string;
  gradeConfidence: number | null;
  matchConfidence: number | null;
  certNo: string | null;
  seller: string | null;
  sellerFeedbackPct: number | null;
  itemCountry: string | null;
  endsAt: string | null;
  demo: boolean;
  lastSeenAt: string;
  /** The matched card; for a sealed product: the product (number empty, image = set logo) */
  card: { id: string; name: string; number: string; setName: string; setOfficialCount: number | null; imageUrl: string | null };
  /** Set when the listing is a sealed product */
  product: { id: string; kind: string; name: string } | null;
  /** Prices converted to the requested display currency (null if no rate) */
  converted: { currency: string; price: number; shipping: number | null; total: number | null } | null;
  /** Estimated cost delivered to the buyer incl. import VAT, in the display currency */
  landed: LandedCost | null;
  /** Price vs market reference for the same grade (item + shipping, before import charges) */
  deal: DealView | null;
}

/** Active listings of one card (seen in the last 24 h, auctions not ended), cheapest first. */
export function getCardListings(db: Db, cardId: string, f: ListingFilters = {}): Promise<ListingView[]> {
  return getListings(db, [cardId], f);
}

/** Active listings of any of the given cards, cheapest first, with the matched card attached. */
export function getListings(db: Db, cardIds: string[], f: ListingFilters = {}): Promise<ListingView[]> {
  return queryListings(db, 'card', cardIds, f);
}

/** Active listings of one sealed product, cheapest first. */
export function getProductListings(db: Db, productId: string, f: ListingFilters = {}): Promise<ListingView[]> {
  return queryListings(db, 'product', [productId], { ...f, grading: 'all', graders: undefined, minGrade: undefined, maxGrade: undefined });
}

async function queryListings(db: Db, by: 'card' | 'product', ids: string[], f: ListingFilters): Promise<ListingView[]> {
  if (!ids.length) return [];
  const idList = sql.join(ids.map((id) => sql`${id}`), sql`, `);
  const cardIds = by === 'card' ? ids : [];
  const conds = [
    by === 'card' ? sql`l.card_id in (${idList})` : sql`l.product_id in (${idList})`,
    // a card search may later mark a product listing 'sealed': its product link is what counts
    by === 'card' ? sql`l.exclusion is null` : sql`true`,
    sql`l.ended_at is null`,
    sql`l.last_seen_at > now() - interval '24 hours'`,
    // eBay's licence (8.1(c)): shown listings at most 6 h older than the newest look at the same card; one that a
    // later fetch did not see again is likely gone
    by === 'card'
      ? sql`l.last_seen_at > (select max(l2.last_seen_at) from listing l2 where l2.card_id = l.card_id) - interval '6 hours'`
      : sql`l.last_seen_at > (select max(l2.last_seen_at) from listing l2 where l2.product_id = l.product_id) - interval '6 hours'`,
    sql`(l.ends_at is null or l.ends_at > now())`,
  ];
  if (f.listingIds?.length) conds.push(sql`l.id in (${sql.join(f.listingIds.map((i) => sql`${i}`), sql`, `)})`);
  if (f.grading === 'raw') conds.push(sql`l.grade_key = 'raw'`);
  if (f.grading === 'graded') conds.push(sql`l.grade_key not in ('raw', 'unknown')`);
  if (f.graders?.length) conds.push(sql`l.grader in (${sql.join(f.graders.map((g) => sql`${g}`), sql`, `)})`);
  if (f.minGrade != null) conds.push(sql`l.grade >= ${f.minGrade}`);
  if (f.maxGrade != null) conds.push(sql`l.grade <= ${f.maxGrade}`);
  if (f.type === 'buyNow') conds.push(sql`l.listing_type <> 'auction'`);
  if (f.type === 'auction') conds.push(sql`l.listing_type = 'auction'`);
  if (f.marketplaces?.length) conds.push(sql`l.marketplace_id in (${sql.join(f.marketplaces.map((m) => sql`${m}`), sql`, `)})`);

  const r = await db.execute<Record<string, unknown>>(by === 'card' ? sql`
    select l.*, (l.price + l.shipping) as total,
           c.name as card_name, c.number as card_number, c.image_url as card_image, s.name as set_name, s.official_count,
           null as product_kind
    from ${listing} l join card c on c.id = l.card_id join card_set s on s.id = c.set_id
    where ${sql.join(conds, sql` and `)}
    order by coalesce(l.price + l.shipping, l.price) asc
    limit 1000` : sql`
    select l.*, (l.price + l.shipping) as total, l.product_id as card_id,
           p.name as card_name, '' as card_number, s.logo_url as card_image, s.name as set_name, null as official_count,
           p.kind as product_kind
    from ${listing} l join product p on p.id = l.product_id join card_set s on s.id = p.set_id
    where ${sql.join(conds, sql` and `)}
    order by coalesce(l.price + l.shipping, l.price) asc
    limit 1000`);
  const views: ListingView[] = r.rows.map((l) => ({
    id: l.id as string,
    marketplace: l.marketplace_id as string,
    externalId: l.external_id as string,
    title: l.title as string,
    url: l.url as string,
    imageUrl: (l.image_url as string) ?? null,
    price: Number(l.price),
    shipping: l.shipping != null ? Number(l.shipping) : null,
    currency: (l.currency as string).trim(),
    total: l.total != null ? Number(l.total) : null,
    listingType: l.listing_type as string,
    grader: (l.grader as string) ?? null,
    grade: l.grade != null ? Number(l.grade) : null,
    gradeKey: l.grade_key as string,
    gradeConfidence: (l.grade_confidence as number) ?? null,
    matchConfidence: (l.match_confidence as number) ?? null,
    certNo: (l.cert_no as string) ?? null,
    seller: (l.seller as string) ?? null,
    sellerFeedbackPct: (l.seller_feedback_pct as number) ?? null,
    itemCountry: l.item_country ? (l.item_country as string).trim() : null,
    endsAt: l.ends_at ? new Date(l.ends_at as string).toISOString() : null,
    demo: !!l.demo,
    lastSeenAt: new Date(l.last_seen_at as string).toISOString(),
    card: {
      id: l.card_id as string,
      name: l.card_name as string,
      number: l.card_number as string,
      setName: l.set_name as string,
      setOfficialCount: (l.official_count as number) ?? null,
      imageUrl: (l.card_image as string) ?? null,
    },
    product: l.product_kind ? { id: l.product_id as string, kind: l.product_kind as string, name: l.card_name as string } : null,
    converted: null,
    landed: null,
    deal: null,
  }));

  const to = f.displayCurrency;
  if (to && f.rates) {
    for (const v of views) {
      const price = convert(v.price, v.currency, to, f.rates);
      const shipping = v.shipping != null ? convert(v.shipping, v.currency, to, f.rates) : null;
      if (price == null) continue;
      v.converted = {
        currency: to,
        price: roundMoney(price, to),
        shipping: shipping != null ? roundMoney(shipping, to) : null,
        total: shipping != null ? roundMoney(price + shipping, to) : null,
      };
    }
  }
  // Cheapest first in one currency; unknown shipping sorts by item price; unconvertible last
  const key = (v: ListingView) => v.converted ? (v.converted.total ?? v.converted.price) : (to ? Infinity : (v.total ?? v.price));
  views.sort((a, b) => key(a) - key(b));
  // eBay item ids are global: the same item found via several eBay sites is kept once (its cheapest view)
  const seen = new Set<string>();
  const unique = views.filter((v) => (seen.has(v.externalId) ? false : (seen.add(v.externalId), true)));

  if (to && f.rates) {
    const rates = f.rates;
    if (f.deliveryCountry) {
      for (const v of unique) {
        v.landed = landedCost({ ...v, marketplace: v.marketplace, deliveryCountry: f.deliveryCountry }, to, rates, f.landed);
      }
    }
    await attachDeals(db, unique, cardIds, to, rates);
  }
  if (f.sort === 'deal') {
    // a current bid is not a price: auctions never lead "best deal", even when ending soon
    const rank = (v: ListingView) => (v.deal ? (v.listingType === 'auction' ? 1 : 0) : 2);
    unique.sort((a, b) => rank(a) - rank(b) || (a.deal?.diffPct ?? 0) - (b.deal?.diffPct ?? 0));
  }
  if (f.sort === 'ending') {
    // soonest-ending auctions first; listings without an end time (fixed price) after them, cheapest first
    const end = (v: ListingView) => (v.endsAt ? new Date(v.endsAt).getTime() : Infinity);
    unique.sort((a, b) => end(a) - end(b));
  }
  return unique.slice(0, f.limit ?? 100);
}

/**
 * An auction's current bid says little about its final price until the last hours, so auctions get a deal
 * rating only when they end within this window (the app shows it as a bid, not as a price).
 */
export const AUCTION_DEAL_WINDOW_H = 3;

export const auctionEndingSoon = (v: Pick<ListingView, 'listingType' | 'endsAt'>, now = Date.now()) =>
  v.listingType === 'auction' && v.endsAt != null && new Date(v.endsAt).getTime() - now <= AUCTION_DEAL_WINDOW_H * 3_600_000;

/** Minimum grade confidence to compare a slab with its grade's market price. */
const DEAL_MIN_GRADE_CONFIDENCE = 0.8;

/** How much cheaper `eur` is than the cheapest other ask in `sorted` (its own ask, if listed, is skipped once). */
export function gapToNext(sorted: number[] | undefined, eur: number): number | null {
  if (!sorted) return null;
  const own = sorted.findIndex((x) => Math.abs(x - eur) < 0.005);
  const others = own >= 0 ? [...sorted.slice(0, own), ...sorted.slice(own + 1)] : sorted;
  if (!others.length) return null;
  return Math.round((1 - eur / others[0]!) * 1000) / 10;
}

/**
 * Deal labels ("−40 % under market", ask medians, under-market alerts, hot deals) rate eBay listings against a
 * price, which eBay's API licence (9(e)) may count as modelling prices: off until eBay agrees in writing.
 * DEAL_LABELS=on turns them on; tests run with them on unless they say otherwise.
 */
export function dealLabelsOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.DEAL_LABELS != null ? env.DEAL_LABELS.trim().toLowerCase() === 'on' : !!env.VITEST;
}

async function attachDeals(db: Db, views: ListingView[], cardIds: string[], to: string, rates: FxRates) {
  if (!dealLabelsOn()) return;
  const refs = await loadReferences(db, [...new Set(views.map((v) => v.card.id))].filter((id) => cardIds.includes(id)));
  // asking prices only: a current bid is not an ask, a worn raw card is not a Near Mint ask
  // listings are compared within their printing: a 1st Edition, a Master Ball pattern or a reverse holo is
  // priced apart from the plain card, and a median of asks is taken over the same printing only
  const slab = (v: ListingView) => (v.gradeKey === 'raw' ? '' : slabGroup(v.title));
  const group = (v: ListingView) => `${v.card.id}#${printingGroup(v.title, v.card.name)}#${slab(v)}`;
  const askItems = views.filter((v) => v.listingType !== 'auction' && !(v.gradeKey === 'raw' && rawCondition(v.title) === 'worn')).map((v) => ({
    id: v.id, cardId: group(v), gradeKey: v.gradeKey,
    // the item price without postage: US sellers charge a flat ~€10 to Europe, which would make every
    // cheap card's median the postage and every UK/EU copy a "deal"
    eur: convert(v.price, v.currency, 'EUR', rates),
  }));
  const asks = askMedians(askItems);
  // every buy-now ask per card, printing and grade, cheapest first: a real mispricing stands apart from the next ask
  const askLists = new Map<string, number[]>();
  for (const a of askItems) if (a.eur != null) askLists.set(`${a.cardId}|${a.gradeKey}`, [...(askLists.get(`${a.cardId}|${a.gradeKey}`) ?? []), a.eur]);
  for (const l of askLists.values()) l.sort((a, b) => a - b);
  for (const v of views) {
    if (v.gradeKey === 'unknown') continue;
    if (v.listingType === 'auction' && !auctionEndingSoon(v)) continue;
    if (v.gradeKey !== 'raw' && (v.gradeConfidence ?? 0) < DEAL_MIN_GRADE_CONFIDENCE) continue;
    // references describe Near Mint copies: a worn raw card is cheap for a reason
    if (v.gradeKey === 'raw' && rawCondition(v.title) === 'worn') continue;
    const printing = printingGroup(v.title, v.card.name);
    // catalog prices cover the plain card and (raw) its reverse holo; other printings only have their own asks
    const catalogRef = printing === '' && slab(v) === '' ? pickReference(refs.get(v.card.id) ?? [], v.gradeKey)
      : printing === 'reverse' && v.gradeKey === 'raw' ? pickReference(refs.get(v.card.id) ?? [], 'raw', 'reverse')
      : null;
    const ref = catalogRef ?? asks.get(`${group(v)}|${v.gradeKey}`) ?? null;
    if (!ref) continue;
    // the item price against the reference (both without postage); the postage shows separately on the listing
    const itemEur = convert(v.price, v.currency, 'EUR', rates);
    const refEur = convert(ref.value, ref.currency, 'EUR', rates);
    const refDisplay = convert(ref.value, ref.currency, to, rates);
    if (itemEur == null || refEur == null || refDisplay == null) continue;
    // a few-cent card: the listing price is mostly postage, a percentage against the market means nothing
    if (v.gradeKey === 'raw' && refEur < MIN_RAW_REFERENCE_EUR) continue;
    const r = rateDeal(itemEur, refEur);
    if (!r) continue;
    v.deal = { ...r, reference: { ...ref, displayValue: roundMoney(refDisplay, to), displayCurrency: to }, gapToNextPct: gapToNext(askLists.get(`${group(v)}|${v.gradeKey}`), itemEur), suspicious: r.diffPct <= SUSPICIOUS_PCT,
      thin: ref.source === 'listings' && (ref.sampleSize ?? 0) < THIN_SAMPLE };
  }
}
