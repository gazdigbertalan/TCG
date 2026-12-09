import { words } from './messages.js';
import { BOXED_KINDS, convert, formatPlain, rawCondition, type FxRates, type ProductKind } from '@tcg/core';
import { alertEvent, appUser, cardScan, hotDeal, notification, sql, type Db } from '@tcg/db';
import type { ListingsConfig } from './config.js';
import { getLatestRates } from './fx.js';
import { recordPriceDaily } from './history.js';
import { dealLabelsOn, getCardListings, refreshCardListings, type ListingView } from './listings.js';

// ───────────────────────── watch rules ─────────────────────────

/** What a card watch looks for (stored in watch.query). */
export interface WatchQuery {
  grading?: 'all' | 'raw' | 'graded';
  grader?: string | null;
  minGrade?: number | null;
}

export interface WatchRow {
  id: string;
  userId: string;
  cardId: string;
  query: WatchQuery;
  targetPrice: number | null;
  targetCurrency: string | null;
  notifyUnderpriced: boolean;
  /** alert when a seller cuts a matching listing's price (incl. shipping) by at least this %, null = off */
  dropPct?: number | null;
}

export function watchMatches(q: WatchQuery, v: ListingView): boolean {
  if (v.gradeKey === 'unknown') return false;
  const graded = v.gradeKey !== 'raw';
  if (q.grading === 'raw' && graded) return false;
  if ((q.grading === 'graded' || q.grader || q.minGrade != null) && !graded) return false;
  if (q.grader && v.grader !== q.grader) return false;
  if (q.minGrade != null && (v.grade ?? 0) < q.minGrade) return false;
  return true;
}

export type WatchRule = 'target_price' | 'price_drop' | 'underpriced';

/** How far a listing's total is under its highest earlier total, % (15 = 15 % cheaper), or null. */
export function priceCutPct(v: Pick<ListingView, 'price' | 'shipping'>, previousHigh: number | null | undefined): number | null {
  if (previousHigh == null || previousHigh <= 0) return null;
  const now = v.price + (v.shipping ?? 0);
  const pct = ((previousHigh - now) / previousHigh) * 100;
  return pct > 0 ? Math.round(pct) : null;
}

/**
 * Which rules a listing fires for a watch, most important first. Auctions are skipped: the current bid
 * says little about the final price. `previousHigh` is the listing's highest earlier price + shipping
 * (its own currency), for price-cut alerts.
 */
export function watchRules(
  w: Pick<WatchRow, 'query' | 'targetPrice' | 'targetCurrency' | 'notifyUnderpriced' | 'dropPct'>, v: ListingView, rates: FxRates,
  previousHigh?: number | null,
): WatchRule[] {
  if (v.listingType === 'auction' || !watchMatches(w.query, v)) return [];
  const rules: WatchRule[] = [];
  if (w.targetPrice != null && w.targetCurrency) {
    const total = convert(v.total ?? v.price, v.currency, w.targetCurrency, rates);
    if (total != null && total <= w.targetPrice) rules.push('target_price');
  }
  if (w.dropPct != null) {
    const cut = priceCutPct(v, previousHigh);
    if (cut != null && cut >= w.dropPct) rules.push('price_drop');
  }
  if (w.notifyUnderpriced && v.deal?.label === 'underpriced' && !v.deal.suspicious && !v.deal.thin) rules.push('underpriced');
  return rules;
}

// ───────────────────────── hot deals ─────────────────────────

export interface HotDealConfig {
  /** at least this far under market, % */
  minPct: number;
  /** further under than this looks like a fake, a scam or a wrong match, % */
  maxPct: number;
  /** ignore cheap cards: reference value of the grade, EUR */
  minReferenceEur: number;
  minMatchConfidence: number;
  minSellerFeedbackPct: number;
  /** a median of asks needs this many listings to be trusted */
  minAskSample: number;
  /** with a reference made of asking prices: % the listing must undercut the next-cheapest ask */
  minGapPct: number;
  /** sealed boxes trade close to their price: a smaller discount is already a deal */
  sealedMinPct: number;
  /** sealed boxes are resealed and weighed by bad sellers: ask more of the seller */
  sealedMinSellerFeedbackPct: number;
}

export const DEFAULT_HOT_DEAL: HotDealConfig = {
  minPct: 35, maxPct: 85, minReferenceEur: 25, minMatchConfidence: 0.85, minSellerFeedbackPct: 95, minAskSample: 6, minGapPct: 20, sealedMinPct: 25, sealedMinSellerFeedbackPct: 98,
};

export function hotDealConfigFromEnv(env: NodeJS.ProcessEnv = process.env): HotDealConfig {
  const n = (k: string, d: number) => (env[k] != null && env[k] !== '' ? Number(env[k]) : d);
  return {
    ...DEFAULT_HOT_DEAL,
    minPct: n('HOT_DEAL_MIN_PCT', DEFAULT_HOT_DEAL.minPct),
    minReferenceEur: n('HOT_DEAL_MIN_VALUE_EUR', DEFAULT_HOT_DEAL.minReferenceEur),
  };
}

/**
 * A listing worth an instant alert to every premium user. Listing views must be in EUR.
 * Conservative on purpose: a false "deal" costs more trust than a missed one.
 */
export function isHotDeal(v: ListingView, cfg: HotDealConfig = DEFAULT_HOT_DEAL): boolean {
  const d = v.deal;
  if (!d || d.suspicious || d.reference.displayCurrency !== 'EUR') return false;
  if (v.listingType === 'auction' || v.shipping == null) return false;
  // sealed: boxes only (single packs are weighed and searched), and no condition words to check
  if (v.product && !BOXED_KINDS.includes(v.product.kind as ProductKind)) return false;
  if (-d.diffPct < (v.product ? cfg.sealedMinPct : cfg.minPct) || -d.diffPct > cfg.maxPct) return false;
  if (d.reference.displayValue < cfg.minReferenceEur) return false;
  if (d.reference.source === 'listings') {
    if ((d.reference.sampleSize ?? 0) < cfg.minAskSample) return false;
    // asking prices run above what cards sell for: several copies near one price is that price, not a deal
    if (d.gapToNextPct == null || d.gapToNextPct < cfg.minGapPct) return false;
  }
  if ((v.matchConfidence ?? 0) < cfg.minMatchConfidence) return false;
  if (v.sellerFeedbackPct != null && v.sellerFeedbackPct < (v.product ? cfg.sealedMinSellerFeedbackPct : cfg.minSellerFeedbackPct)) return false;
  if (!v.product && v.gradeKey === 'raw' && rawCondition(v.title) !== 'nm') return false;
  return true;
}

// ───────────────────────── messages ─────────────────────────

const gradeText = (v: ListingView, raw = 'Raw') => (v.grader && v.grade != null ? `${v.grader} ${v.grade}` : raw);
const cardText = (v: ListingView) => `${v.card.name} ${v.card.setOfficialCount ? `${v.card.number}/${v.card.setOfficialCount}` : v.card.number}`;
const MARKET_NAME: Record<string, string> = {
  ebay_us: 'eBay US', ebay_gb: 'eBay UK', ebay_de: 'eBay DE', ebay_fr: 'eBay FR', ebay_it: 'eBay IT', ebay_es: 'eBay ES', ebay_nl: 'eBay NL',
};

export interface Message { title: string; body: string; data: Record<string, unknown> }

/** Notification text and app payload, priced in the user's currency. */
export function buildMessage(
  kind: 'hot_deal' | WatchRule, v: ListingView, currency: string, rates: FxRates, lang = 'en', previousHigh?: number | null,
): Message {
  const w = words(lang);
  const money = (value: number, from: string) => {
    const x = convert(value, from, currency, rates);
    return x == null ? formatPlain(value, from, lang) : formatPlain(x, currency, lang);
  };
  const total = money(v.total ?? v.price, v.currency);
  const market = v.deal ? money(v.deal.reference.value, v.deal.reference.currency) : null;
  const pct = v.deal ? `${v.deal.diffPct}%` : '';
  const where = MARKET_NAME[v.marketplace] ?? v.marketplace;
  // a median of current asking prices is not a market (sold) price: say so
  const asks = v.deal?.reference.priceType === 'ask_median';
  const grade = gradeText(v, w.raw);
  const cut = kind === 'price_drop' ? priceCutPct(v, previousHigh) : null;
  const title = kind === 'hot_deal'
    ? `🔥 ${pct} ${grade} ${cardText(v)}`
    : kind === 'target_price'
      ? `🎯 ${w.targetHit}: ${grade} ${cardText(v)}`
      : kind === 'price_drop'
        ? `✂️ ${w.priceCut} −${cut ?? 0}%: ${grade} ${cardText(v)}`
        : `📉 ${asks ? w.belowAsks : w.underMarket}: ${grade} ${cardText(v)} ${pct}`;
  const was = kind === 'price_drop' && previousHigh != null ? ` (${w.was} ${money(previousHigh, v.currency)})` : '';
  const body = [`${total} ${w.inclShipping}${was}`, market && `${asks ? w.medianAsk : w.market} ${market}`, where].filter(Boolean).join(' · ');
  return {
    title,
    body,
    data: {
      listingId: v.id, cardId: v.card.id, url: v.url, imageUrl: v.imageUrl ?? v.card.imageUrl, title: v.title,
      grade: gradeText(v), card: cardText(v), setName: v.card.setName, marketplace: v.marketplace,
      price: v.price, shipping: v.shipping, currency: v.currency, diffPct: v.deal?.diffPct ?? null,
      reference: v.deal ? { value: v.deal.reference.value, currency: v.deal.reference.currency, source: v.deal.reference.source } : null,
      demo: v.demo,
      ...(cut != null ? { cutPct: cut, previousHigh } : {}),
    },
  };
}

// ───────────────────────── storing alerts ─────────────────────────

const PREMIUM_PLANS = ['pro', 'dealer'] as const;

/** Store new hot deals and notify every premium user once per deal. Returns the number of new deals. */
export async function recordHotDeals(db: Db, views: ListingView[], rates: FxRates, cfg: HotDealConfig = DEFAULT_HOT_DEAL): Promise<number> {
  let fresh = 0;
  for (const v of views.filter((x) => isHotDeal(x, cfg))) {
    const [row] = await db.insert(hotDeal).values({
      listingId: v.id, cardId: v.card.id, gradeKey: v.gradeKey, diffPct: v.deal!.diffPct,
      totalEur: (v.converted?.total ?? v.converted?.price ?? 0).toFixed(2),
      referenceEur: v.deal!.reference.displayValue.toFixed(2), referenceSource: v.deal!.reference.source,
    }).onConflictDoNothing().returning({ id: hotDeal.id });
    if (!row) continue;
    fresh++;
    const users = await db.execute<{ id: string; display_currency: string; locale: string }>(sql`
      select id, display_currency, locale from ${appUser} where plan in (${sql.join(PREMIUM_PLANS.map((p) => sql`${p}`), sql`, `)})`);
    for (const u of users.rows) {
      const m = buildMessage('hot_deal', v, u.display_currency.trim(), rates, u.locale);
      await db.insert(notification).values({
        userId: u.id, kind: 'hot_deal', hotDealId: row.id, listingId: v.id, cardId: v.card.id,
        title: m.title, body: m.body, data: m.data, deepLink: `tcgradar://card/${v.card.id}`,
      }).onConflictDoNothing();
    }
  }
  return fresh;
}

async function loadWatches(db: Db, cardId: string): Promise<(WatchRow & { currency: string; locale: string })[]> {
  const r = await db.execute<Record<string, unknown>>(sql`
    select w.id, w.user_id, w.card_id, w.query, w.target_price, w.target_currency, w.notify_underpriced, w.drop_pct, u.display_currency, u.locale
    from watch w join app_user u on u.id = w.user_id
    where w.card_id = ${cardId} and w.active and w.kind = 'card'`);
  return r.rows.map((w) => ({
    id: w.id as string, userId: w.user_id as string, cardId: w.card_id as string, query: (w.query ?? {}) as WatchQuery,
    targetPrice: w.target_price != null ? Number(w.target_price) : null,
    targetCurrency: w.target_currency ? (w.target_currency as string).trim() : null,
    notifyUnderpriced: !!w.notify_underpriced, dropPct: w.drop_pct != null ? Number(w.drop_pct) : null, currency: (w.display_currency as string).trim(), locale: w.locale as string,
  }));
}

/** Highest earlier price + shipping of each listing in the last 30 days (listing currency). */
export async function previousHighs(db: Db, listingIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!listingIds.length) return out;
  const r = await db.execute<{ listing_id: string; high: string }>(sql`
    select listing_id, max(price + coalesce(shipping, 0)) as high from listing_price_snapshot
    where listing_id in (${sql.join(listingIds.map((id) => sql`${id}`), sql`, `)})
      and observed_at > now() - interval '30 days'
    group by listing_id`);
  for (const x of r.rows) out.set(x.listing_id, Number(x.high));
  return out;
}

/** Fire watch rules for one card's listings; each (watch, listing, rule) alerts once. Returns new alerts. */
export async function checkWatches(db: Db, cardId: string, views: ListingView[], rates: FxRates): Promise<number> {
  const watches = await loadWatches(db, cardId);
  const highs = watches.some((w) => w.dropPct != null) ? await previousHighs(db, views.map((v) => v.id)) : new Map<string, number>();
  let fresh = 0;
  for (const w of watches) {
    for (const v of views) {
      // a listing that fires several rules is one alert (the first: target, then price cut, then under market)
      const high = highs.get(v.id) ?? null;
      const rule = watchRules(w, v, rates, high)[0];
      if (!rule) continue;
      const payload = { total: v.total, currency: v.currency, ...(rule === 'price_drop' ? { previousHigh: high } : {}) };
      const [ev] = await db.insert(alertEvent).values({ watchId: w.id, listingId: v.id, rule, payload })
        .onConflictDoNothing().returning({ id: alertEvent.id });
      if (!ev) continue;
      fresh++;
      const m = buildMessage(rule, v, w.currency, rates, w.locale, high);
      await db.insert(notification).values({
        userId: w.userId, kind: 'watch', alertEventId: ev.id, listingId: v.id, cardId,
        title: m.title, body: m.body, data: m.data, deepLink: `tcgradar://card/${cardId}`,
      });
    }
    await db.execute(sql`update watch set last_checked_at = now() where id = ${w.id}`);
  }
  return fresh;
}

/** Evaluate freshly loaded listings of one card (used by the scanner and when a user opens a card). */
export async function evaluateCard(db: Db, cardId: string, rates: FxRates, deliveryCountry: string, cfg: ListingsConfig, hot: HotDealConfig) {
  const views = await getCardListings(db, cardId, { displayCurrency: 'EUR', rates, deliveryCountry, landed: cfg.landed, limit: 1000 });
  const alerts = await checkWatches(db, cardId, views, rates);
  const deals = await recordHotDeals(db, views, rates, hot);
  await recordPriceDaily(db, cardId, views, rates);
  return { listings: views.length, alerts, hotDeals: deals };
}

// ───────────────────────── scanner ─────────────────────────

export interface ScanOptions {
  /** most cards to refresh from the marketplaces this run */
  cardsPerRun: number;
  /** marketplace calls this run may make (a card costs one per result page and marketplace); stops early when spent */
  callsPerRun?: number;
  /** most valuable cards (by raw market price) scanned for hot deals besides watched ones */
  hotListSize: number;
  /** re-scan a watched card at most this often */
  watchedEveryMin: number;
  hot: HotDealConfig;
}

/** Watched cards first (oldest scan first), then the hot list of valuable cards. */
export async function pickCardsToScan(db: Db, o: Pick<ScanOptions, 'cardsPerRun' | 'hotListSize' | 'watchedEveryMin'>): Promise<string[]> {
  const r = await db.execute<{ card_id: string }>(sql`
    with watched as (
      select distinct card_id from watch where active and card_id is not null
    ), valuable as (
      select card_id from (
        select distinct on (card_id) card_id, value from reference_price
        where grade_key = 'raw' and source = 'cardmarket' and price_type = 'trend' and currency = 'EUR'
        order by card_id, as_of_date desc
      ) t order by value desc limit ${o.hotListSize}
    ), candidates as (
      select card_id, 0 as prio from watched
      union all
      select card_id, 1 as prio from valuable where card_id not in (select card_id from watched)
    )
    select c.card_id from candidates c left join ${cardScan} s on s.card_id = c.card_id
    where c.prio = 1 or s.last_scanned_at is null or s.last_scanned_at < now() - make_interval(mins => ${o.watchedEveryMin})
    order by c.prio, s.last_scanned_at nulls first
    limit ${o.cardsPerRun}`);
  return r.rows.map((x) => x.card_id);
}

export interface ScanResult { cards: number; listings: number; alerts: number; hotDeals: number; errors: number }

export async function runAlertScan(db: Db, cfg: ListingsConfig, o: ScanOptions, log?: { warn: (o: object, m: string) => void }): Promise<ScanResult> {
  const fx = await getLatestRates(db);
  // the hot list only feeds deal labels: while they are off, scan watched cards alone
  const ids = await pickCardsToScan(db, dealLabelsOn() ? o : { ...o, hotListSize: 0 });
  const res: ScanResult = { cards: 0, listings: 0, alerts: 0, hotDeals: 0, errors: 0 };
  let calls = 0;
  for (const id of ids) {
    if (o.callsPerRun != null && calls >= o.callsPerRun) break;
    try {
      const fetched = await refreshCardListings(db, cfg, id, { maxPages: cfg.scanMaxPages });
      calls += (fetched ?? []).reduce((n, r) => n + (r.calls ?? 0), 0);
      const r = await evaluateCard(db, id, fx.rates, cfg.deliveryCountry, cfg, o.hot);
      res.cards++; res.listings += r.listings; res.alerts += r.alerts; res.hotDeals += r.hotDeals;
    } catch (e) {
      res.errors++;
      log?.warn({ cardId: id, err: e instanceof Error ? e.message : String(e) }, 'scan failed');
    }
    await db.insert(cardScan).values({ cardId: id, lastScannedAt: new Date() })
      .onConflictDoUpdate({ target: cardScan.cardId, set: { lastScannedAt: sql`now()` } });
  }
  return res;
}
