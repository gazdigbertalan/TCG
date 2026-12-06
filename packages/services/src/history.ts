import { convert, median, rawCondition, roundMoney, type FxRates } from '@tcg/core';
import { priceDaily, sql, type Db } from '@tcg/db';
import type { ListingView } from './listings.js';
import { loadReferences, pickReference, type MarketReference } from './reference.js';

// ───────────────────────── daily record ─────────────────────────

export interface DailyRow { gradeKey: string; refEur: number | null; minAskEur: number | null; medianAskEur: number | null; count: number }

/**
 * One row per grade from a card's current listings: cheapest and median buy-now ask (item + shipping, EUR)
 * and the market reference of the grade. Auctions, unknown grades, worn raw copies and asks
 * without known shipping are left out: they are not comparable prices.
 */
export function dailyRows(views: ListingView[], refs: MarketReference[], rates: FxRates): DailyRow[] {
  const asks = new Map<string, number[]>();
  for (const v of views) {
    // generated demo listings never enter the stored history
    if (v.demo || v.gradeKey === 'unknown' || v.listingType === 'auction' || v.total == null) continue;
    if (v.gradeKey === 'raw' && rawCondition(v.title) === 'worn') continue;
    const eur = convert(v.total, v.currency, 'EUR', rates);
    if (eur == null) continue;
    asks.set(v.gradeKey, [...(asks.get(v.gradeKey) ?? []), eur]);
  }
  const grades = new Set([...asks.keys(), ...(pickReference(refs, 'raw') ? ['raw'] : [])]);
  const out: DailyRow[] = [];
  for (const g of grades) {
    const vals = asks.get(g) ?? [];
    const ref = pickReference(refs, g);
    const refEur = ref ? convert(ref.value, ref.currency, 'EUR', rates) : null;
    const med = median(vals);
    out.push({
      gradeKey: g,
      refEur: refEur != null ? roundMoney(refEur, 'EUR') : null,
      minAskEur: vals.length ? roundMoney(Math.min(...vals), 'EUR') : null,
      medianAskEur: med != null ? roundMoney(med, 'EUR') : null,
      count: vals.length,
    });
  }
  return out;
}

/** Store today's prices of a card (one row per grade, overwritten during the day). */
export async function recordPriceDaily(db: Db, cardId: string, views: ListingView[], rates: FxRates): Promise<number> {
  const refs = (await loadReferences(db, [cardId])).get(cardId) ?? [];
  const rows = dailyRows(views, refs, rates);
  for (const r of rows) {
    const values = {
      cardId, gradeKey: r.gradeKey, date: sql`current_date` as unknown as string,
      refPriceEur: r.refEur?.toFixed(2) ?? null, minAskEur: r.minAskEur?.toFixed(2) ?? null,
      medianAskEur: r.medianAskEur?.toFixed(2) ?? null, activeListings: r.count,
    };
    await db.insert(priceDaily).values(values).onConflictDoUpdate({
      target: [priceDaily.cardId, priceDaily.gradeKey, priceDaily.date],
      set: { refPriceEur: values.refPriceEur, minAskEur: values.minAskEur, medianAskEur: values.medianAskEur, activeListings: r.count },
    });
  }
  return rows.length;
}

// ───────────────────────── reading ─────────────────────────

export interface HistoryPoint {
  date: string;
  /** market reference of the grade (Cardmarket trend for raw) */
  market: number | null;
  /** cheapest buy-now ask incl. shipping */
  lowestAsk: number | null;
}

export interface CardHistory {
  gradeKey: string;
  /** grades with any stored price, raw first */
  grades: string[];
  currency: string;
  days: number;
  points: HistoryPoint[];
  /** what the market line is: e.g. cardmarket/trend */
  marketSource: { source: string; priceType: string } | null;
  /** Cardmarket's own averages for raw cards (display currency) */
  averages: { trend: number | null; avg7: number | null; avg30: number | null } | null;
  /** generated points (demo mode): there is no stored history to show yet */
  demo: boolean;
}

export interface HistoryOptions {
  gradeKey: string;
  days: number;
  currency: string;
  rates: FxRates;
  /** demo listings: draw a generated history ending at today's market price and this lowest ask */
  demo?: { lowestAsk: number | null };
  /** for tests */
  today?: string;
}

const day = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);

/** Price history of one card and grade, oldest first, in the display currency (latest FX rates). */
export async function cardHistory(db: Db, cardId: string, o: HistoryOptions): Promise<CardHistory> {
  const money = (v: unknown, from: string) => {
    if (v == null) return null;
    const x = convert(Number(v), from, o.currency, o.rates);
    return x == null ? null : roundMoney(x, o.currency);
  };
  const refs = (await loadReferences(db, [cardId])).get(cardId) ?? [];
  const ref = pickReference(refs, o.gradeKey);

  const daily = await db.execute<Record<string, unknown>>(sql`
    select grade_key, date, ref_price_eur, min_ask_eur from ${priceDaily}
    where card_id = ${cardId} and date > current_date - ${o.days}::int order by date`);
  const byDate = new Map<string, HistoryPoint>();
  const point = (d: string) => byDate.get(d) ?? (byDate.set(d, { date: d, market: null, lowestAsk: null }), byDate.get(d)!);
  const grades = new Set<string>(['raw']);
  for (const r of (await db.execute<{ grade_key: string }>(sql`select distinct grade_key from ${priceDaily} where card_id = ${cardId}`)).rows) {
    grades.add(r.grade_key);
  }
  for (const r of daily.rows) {
    if (r.grade_key !== o.gradeKey) continue;
    const p = point(day(r.date));
    p.lowestAsk = money(r.min_ask_eur, 'EUR');
    p.market = money(r.ref_price_eur, 'EUR');
  }
  // the reference source keeps its own daily values (Cardmarket refreshes every day): they win over the daily record
  if (ref && ref.source !== 'listings') {
    const series = await db.execute<Record<string, unknown>>(sql`
      select as_of_date, value, currency from reference_price
      where card_id = ${cardId} and grade_key = ${ref.gradeKey} and source = ${ref.source} and price_type = ${ref.priceType}
        and variant = ${ref.variant ?? 'normal'} and as_of_date > current_date - ${o.days}::int
      order by as_of_date`);
    for (const r of series.rows) point(day(r.as_of_date)).market = money(r.value, String(r.currency).trim());
  }

  let averages: CardHistory['averages'] = null;
  if (o.gradeKey === 'raw' && ref?.source === 'cardmarket') {
    const of = (type: string) => {
      const r = refs.find((x) => x.gradeKey === 'raw' && x.source === 'cardmarket' && x.priceType === type && x.variant === ref.variant);
      return r ? money(r.value, r.currency) : null;
    };
    averages = { trend: of('trend'), avg7: of('avg7'), avg30: of('avg30') };
  }

  let points = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  let demo = false;
  if (o.demo) {
    const market = points.at(-1)?.market ?? (ref ? money(ref.value, ref.currency) : null);
    const ask = o.demo.lowestAsk;
    if (market != null || ask != null) {
      points = demoSeries(`${cardId}|${o.gradeKey}`, o.days, market, ask, o.currency, o.today);
      demo = true;
    }
  }
  return {
    gradeKey: o.gradeKey,
    grades: [...grades].sort((a, b) => (a === 'raw' ? -1 : b === 'raw' ? 1 : a.localeCompare(b))),
    currency: o.currency,
    days: o.days,
    points,
    marketSource: ref ? { source: ref.source, priceType: ref.priceType } : null,
    averages,
    demo,
  };
}

// ───────────────────────── demo ─────────────────────────

function seeded(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/**
 * A daily random walk that ends exactly at today's prices: a smooth market line and a jumpier
 * lowest ask a little under it. Deterministic per card and grade so the chart does not change on reload.
 */
export function demoSeries(seed: string, days: number, market: number | null, ask: number | null, currency: string, today?: string): HistoryPoint[] {
  const rnd = seeded(seed);
  const n = Math.max(2, days);
  // walk backwards from today: market moves ±1.5 % a day with a slight drift, asks ±4 % around it
  const drift = (rnd() - 0.5) * 0.01;
  const m: number[] = [1];
  for (let i = 1; i < n; i++) m.push(m[i - 1]! * (1 - drift + (rnd() - 0.5) * 0.03));
  const a = m.map((x, i) => (i === 0 ? 1 : x * (0.9 + rnd() * 0.12)));
  const end = new Date(`${today ?? new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  const out: HistoryPoint[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(end.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    out.push({
      date: d,
      market: market != null ? roundMoney(market * m[i]!, currency) : null,
      lowestAsk: ask != null ? roundMoney(ask * a[i]!, currency) : null,
    });
  }
  return out;
}
