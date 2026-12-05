import type { FxRates } from '@tcg/core';
import { fetchEcbRates, type FxSnapshot } from '@tcg/connectors';
import { fxRate, sql, type Db } from '@tcg/db';

/** Store the latest ECB rates (base EUR). Idempotent per date. */
export async function syncFxRates(db: Db, fetchRates: () => Promise<FxSnapshot> = () => fetchEcbRates()): Promise<FxSnapshot> {
  const fx = await fetchRates();
  await db.insert(fxRate)
    .values(Object.entries(fx.rates).map(([quote, rate]) => ({ date: fx.date, base: 'EUR', quote, rate: String(rate) })))
    .onConflictDoUpdate({ target: [fxRate.date, fxRate.base, fxRate.quote], set: { rate: sql`excluded.rate` } });
  cache = null;
  return fx;
}

let cache: { at: number; value: { date: string | null; rates: FxRates } } | null = null;

/** Latest stored rates per currency (cached for 10 minutes). Empty table → only EUR. */
export async function getLatestRates(db: Db): Promise<{ date: string | null; rates: FxRates }> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.value;
  const r = await db.execute<{ quote: string; rate: string; date: string }>(sql`
    select distinct on (quote) quote, rate, date::text as date from ${fxRate}
    where base = 'EUR' order by quote, date desc`);
  const rates: FxRates = { EUR: 1 };
  let date: string | null = null;
  for (const row of r.rows) {
    rates[row.quote.trim()] = Number(row.rate);
    if (!date || row.date > date) date = row.date;
  }
  const value = { date, rates };
  cache = { at: Date.now(), value };
  return value;
}
