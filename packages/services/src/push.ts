import { sql, type Db } from '@tcg/db';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

type PendingRow = { notification_id: string; user_id: string; title: string; body: string; kind: string; card_id: string | null; listing_url: string | null };
interface ExpoTicket { status: 'ok' | 'error'; id?: string; message?: string; details?: { error?: string } }

export interface PushResult { sent: number; failed: number; skipped: number }

/**
 * Send push notifications for in-app notifications that have none yet (Expo push service).
 * Only recent ones (last hour), honours the user's push switch and hourly cap; every
 * notification gets one notification_log row, so nothing is sent twice.
 */
export async function sendPendingPushes(db: Db, fetchImpl: typeof fetch = fetch): Promise<PushResult> {
  const pending = await db.execute<PendingRow>(sql`
    select n.id as notification_id, n.user_id, n.title, n.body, n.kind, n.card_id, n.data->>'url' as listing_url
    from notification n
    where n.created_at > now() - interval '1 hour'
      and not exists (select 1 from notification_log l where l.notification_id = n.id and l.channel = 'push')
    order by n.created_at
    limit 500`);
  const res: PushResult = { sent: 0, failed: 0, skipped: 0 };
  if (!pending.rows.length) return res;

  const userIds = [...new Set(pending.rows.map((r) => r.user_id))];
  const ids = sql.join(userIds.map((u) => sql`${u}`), sql`, `);
  const tokens = await db.execute<{ user_id: string; token: string }>(sql`
    select user_id, token from push_token where revoked_at is null and user_id in (${ids})`);
  const prefs = await db.execute<{ user_id: string; push_enabled: boolean; max_push_per_hour: number }>(sql`
    select user_id, push_enabled, max_push_per_hour from notification_pref where user_id in (${ids})`);
  const sentLastHour = await db.execute<{ user_id: string; n: number }>(sql`
    select nt.user_id, count(*)::int as n from notification_log l join notification nt on nt.id = l.notification_id
    where l.channel = 'push' and l.status = 'sent' and l.created_at > now() - interval '1 hour' and nt.user_id in (${ids})
    group by nt.user_id`);

  const tokensOf = new Map<string, string[]>();
  for (const t of tokens.rows) tokensOf.set(t.user_id, [...(tokensOf.get(t.user_id) ?? []), t.token]);
  const prefOf = new Map(prefs.rows.map((p) => [p.user_id, p]));
  const count = new Map(sentLastHour.rows.map((r) => [r.user_id, r.n]));

  const log = (notificationId: string, status: string, error: string | null = null) => db.execute(sql`
    insert into notification_log (notification_id, channel, status, error) values (${notificationId}, 'push', ${status}, ${error})
    on conflict do nothing`);

  const messages: { notificationId: string; to: string; title: string; body: string; data: object }[] = [];
  for (const n of pending.rows) {
    const pref = prefOf.get(n.user_id);
    const userTokens = tokensOf.get(n.user_id) ?? [];
    const cap = pref?.max_push_per_hour ?? 10;
    if (pref && !pref.push_enabled) { await log(n.notification_id, 'skipped_disabled'); res.skipped++; continue; }
    if (!userTokens.length) { await log(n.notification_id, 'skipped_no_device'); res.skipped++; continue; }
    if ((count.get(n.user_id) ?? 0) >= cap) { await log(n.notification_id, 'rate_limited'); res.skipped++; continue; }
    count.set(n.user_id, (count.get(n.user_id) ?? 0) + 1);
    for (const to of userTokens) {
      messages.push({
        notificationId: n.notification_id, to, title: n.title, body: n.body,
        data: { notificationId: n.notification_id, kind: n.kind, cardId: n.card_id, url: n.listing_url },
      });
    }
  }

  // Expo accepts up to 100 messages per request
  const done = new Set<string>();
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    let tickets: ExpoTicket[] = [];
    let error: string | null = null;
    try {
      const r = await fetchImpl(EXPO_PUSH_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(chunk.map(({ notificationId: _, ...m }) => ({ ...m, sound: 'default', channelId: 'deals', priority: 'high' }))),
      });
      if (!r.ok) error = `HTTP ${r.status}`;
      else tickets = ((await r.json()) as { data: ExpoTicket[] }).data ?? [];
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    for (const [j, m] of chunk.entries()) {
      const t = tickets[j];
      if (t?.details?.error === 'DeviceNotRegistered') {
        await db.execute(sql`update push_token set revoked_at = now() where token = ${m.to}`);
      }
      if (done.has(m.notificationId)) continue;
      done.add(m.notificationId);
      if (t?.status === 'ok') { await log(m.notificationId, 'sent'); res.sent++; }
      else { await log(m.notificationId, 'failed', error ?? t?.message ?? 'no ticket'); res.failed++; }
    }
    if (!error) {
      await db.execute(sql`update push_token set last_used_at = now() where token in (${sql.join(chunk.map((m) => sql`${m.to}`), sql`, `)})`);
    }
  }
  return res;
}
