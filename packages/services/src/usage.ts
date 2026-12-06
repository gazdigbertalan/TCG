/**
 * Marketplace call accounting. eBay allows 5 000 Browse calls a day per application: every call is counted per
 * hour, and the last 24 hours are checked before a fetch, so neither users nor the scanner can run past the limit.
 */
import { apiUsage, sql, type Db } from '@tcg/db';

export async function recordCalls(db: Db, source: string, calls: number): Promise<void> {
  if (calls <= 0) return;
  await db.insert(apiUsage).values({ hour: sql`date_trunc('hour', now())` as unknown as Date, source, calls })
    .onConflictDoUpdate({ target: [apiUsage.hour, apiUsage.source], set: { calls: sql`${apiUsage.calls} + ${calls}` } });
}

/** Calls made in the last 24 hours (whole hours, so a little more than 24 h: errs on the safe side). */
export async function callsLast24h(db: Db, source: string): Promise<number> {
  const r = await db.execute<{ n: number }>(sql`
    select coalesce(sum(calls), 0)::int as n from ${apiUsage}
    where source = ${source} and hour >= date_trunc('hour', now()) - interval '24 hours'`);
  return r.rows[0]?.n ?? 0;
}

/**
 * Housekeeping, once a day: listings not seen for `listingDays` days are gone from the marketplace (their daily
 * price summary in price_daily stays), stored eBay payloads are dropped (nothing reads them), and old fetch and
 * usage records are removed. Batched, so a large backlog does not hold long locks.
 */
export async function cleanup(db: Db, o: { listingDays?: number } = {}): Promise<{ listings: number; payloads: number; fetches: number; usage: number }> {
  const days = o.listingDays ?? 30;
  let listings = 0;
  for (;;) {
    const r = await db.execute(sql`
      delete from listing where id in (
        select id from listing where last_seen_at < now() - make_interval(days => ${days}) limit 2000)`);
    listings += r.rowCount ?? 0;
    if ((r.rowCount ?? 0) < 2000) break;
  }
  let payloads = 0;
  for (;;) {
    const r = await db.execute(sql`
      update listing set raw_payload = null where id in (select id from listing where raw_payload is not null limit 2000)`);
    payloads += r.rowCount ?? 0;
    if ((r.rowCount ?? 0) < 2000) break;
  }
  const fetches = (await db.execute(sql`delete from listing_fetch where fetched_at < now() - interval '7 days'`)).rowCount ?? 0;
  const usage = (await db.execute(sql`delete from api_usage where hour < now() - interval '30 days'`)).rowCount ?? 0;
  return { listings, payloads, fetches, usage };
}
