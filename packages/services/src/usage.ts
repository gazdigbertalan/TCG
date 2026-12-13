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
 * Housekeeping, every few hours. eBay's API licence (8.1(b)) wants a listing gone from the app once it is no longer
 * public, and copies kept only while needed: ended listings, auctions past their end and listings not seen for
 * `listingDays` days (the app shows only those seen in the last 24 h) are deleted, with the in-app notifications
 * that showed them. Stored eBay payloads are dropped, the eBay ask figures of the daily summary are kept for
 * `askDays` days only, and old fetch and usage records go. Batched, so a backlog does not hold long locks.
 */
export async function cleanup(db: Db, o: { listingDays?: number; askDays?: number } = {}): Promise<{ listings: number; notifications: number; payloads: number; asks: number; fetches: number; usage: number; prices: number; compacted: string[] }> {
  const days = o.listingDays ?? 2;
  let listings = 0;
  for (;;) {
    const r = await db.execute(sql`
      delete from listing where id in (
        select id from listing
        where ended_at is not null or ends_at < now() - interval '1 hour' or last_seen_at < now() - make_interval(days => ${days})
        limit 2000)`);
    listings += r.rowCount ?? 0;
    if ((r.rowCount ?? 0) < 2000) break;
  }
  // test-mode scanner pictures (scan_debug) are kept 7 days
  await db.execute(sql`delete from scan_debug where created_at < now() - interval '7 days'`);
  // a deleted listing leaves its notification with listing_id null: the snapshot (price, photo, link) goes too
  const notifications = (await db.execute(sql`
    delete from notification where listing_id is null and kind in ('watch', 'hot_deal')`)).rowCount ?? 0;
  let payloads = 0;
  for (;;) {
    const r = await db.execute(sql`
      update listing set raw_payload = null where id in (select id from listing where raw_payload is not null limit 2000)`);
    payloads += r.rowCount ?? 0;
    if ((r.rowCount ?? 0) < 2000) break;
  }
  const asks = (await db.execute(sql`
    update price_daily set min_ask_eur = null, median_ask_eur = null, active_listings = 0
    where date < current_date - ${o.askDays ?? 30}::int and (min_ask_eur is not null or median_ask_eur is not null or active_listings <> 0)`)).rowCount ?? 0;
  const fetches = (await db.execute(sql`delete from listing_fetch where fetched_at < now() - interval '7 days'`)).rowCount ?? 0;
  const usage = (await db.execute(sql`delete from api_usage where hour < now() - interval '30 days'`)).rowCount ?? 0;

  // Price history: every card's newest price stays; older days only of the main price (Cardmarket trend, TCGplayer
  // market): 120 days for cards someone collects or watches (their charts), 7 days for the rest. Cardmarket and
  // TCGplayer prices of 20 000 cards every day (~150 000 rows) filled the database (1 GB) in a few weeks.
  let prices = 0;
  for (;;) {
    const r = await db.execute(sql`
      delete from reference_price where ctid in (
        select rp.ctid from reference_price rp
        where exists (select 1 from reference_price n where n.card_id = rp.card_id and n.variant = rp.variant
            and n.grade_key = rp.grade_key and n.source = rp.source and n.price_type = rp.price_type and n.as_of_date > rp.as_of_date)
          and (rp.price_type not in ('trend', 'market') or rp.as_of_date < current_date - 120
            or (rp.as_of_date < current_date - 7
                and not (exists (select 1 from collection_item ci where ci.card_id = rp.card_id)
                         or exists (select 1 from watch w where w.card_id = rp.card_id))))
        limit 20000)`);
    prices += r.rowCount ?? 0;
    if ((r.rowCount ?? 0) < 20000) break;
  }
  // space freed by deletes is reused; a table far larger than its rows (listings whose raw payloads were dropped)
  // is rewritten once to give it back
  const compacted: string[] = [];
  if (prices) await db.execute(sql`vacuum reference_price`).catch(() => undefined);
  for (const t of ['listing', 'listing_price_snapshot']) {
    const r = await db.execute<{ bytes: string; rows: string }>(sql`
      select pg_total_relation_size(${t}::regclass)::text as bytes, (select count(*) from ${sql.raw(t)})::text as rows`);
    const bytes = Number(r.rows[0]?.bytes ?? 0), rows = Number(r.rows[0]?.rows ?? 0);
    if (bytes > 100e6 && bytes > (rows + 1000) * 4000) {
      await db.execute(sql.raw(`vacuum full ${t}`)).then(() => compacted.push(t), () => undefined);
    }
  }
  // A full database (the plan's limit) has no room left to rewrite a table: the eBay price history goes (it builds up
  // again from the next fetches; only its price-drop watching starts over), then the listings are rewritten again
  const size = async () => Number((await db.execute<{ b: string }>(sql`select pg_database_size(current_database())::text as b`)).rows[0]?.b ?? 0);
  if (!compacted.includes('listing') && (await size()) > 900e6) {
    await db.execute(sql`truncate listing_price_snapshot`).then(() => compacted.push('listing_price_snapshot (emptied)'), () => undefined);
    await db.execute(sql`vacuum full listing`).then(() => compacted.push('listing'), () => undefined);
  }
  return { listings, notifications, payloads, asks, fetches, usage, prices, compacted };
}
