import { pushToken, sql, type Db } from '@tcg/db';
import { getLatestRates, getListings, type ListingsConfig } from '@tcg/services';
import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';

const PREMIUM = new Set(['pro', 'dealer']);
const HOT_DEAL_WINDOW_H = 72;

export async function alertRoutes(app: FastifyInstance, db: Db, auth: preHandlerHookHandler, cfg: ListingsConfig) {
  /** Notification centre: watch alerts and hot deals, newest first. */
  app.get('/alerts', { preHandler: auth }, async (req) => {
    const { limit, kind } = z.object({
      limit: z.coerce.number().int().min(1).max(200).default(50),
      kind: z.enum(['watch', 'hot_deal']).optional(),
    }).parse(req.query);
    const user = req.user!;
    const rows = await db.execute<Record<string, unknown>>(sql`
      select id, kind, title, body, data, card_id, listing_id, read_at, created_at from notification
      where user_id = ${user.id} ${kind ? sql`and kind = ${kind}` : sql``}
      order by created_at desc limit ${limit}`);
    const unread = await db.execute<{ n: number }>(sql`select count(*)::int as n from notification where user_id = ${user.id} and read_at is null`);
    return {
      unread: unread.rows[0]!.n,
      items: rows.rows.map((n) => ({
        id: n.id, kind: n.kind, title: n.title, body: n.body, data: n.data ?? {}, cardId: n.card_id, listingId: n.listing_id,
        read: n.read_at != null, createdAt: new Date(n.created_at as string).toISOString(),
      })),
    };
  });

  app.post('/alerts/read', { preHandler: auth }, async (req) => {
    const { ids } = z.object({ ids: z.array(z.uuid()).max(500).optional() }).parse(req.body ?? {});
    const user = req.user!;
    await db.execute(sql`
      update notification set read_at = now() where user_id = ${user.id} and read_at is null
      ${ids?.length ? sql`and id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})` : sql``}`);
    return { ok: true };
  });

  /** Delete alerts from the notification centre: the given ids, or all with { all: true }. */
  app.post('/alerts/delete', { preHandler: auth }, async (req, reply) => {
    const b = z.object({ ids: z.array(z.uuid()).max(500).optional(), all: z.boolean().optional() }).strict().parse(req.body ?? {});
    if (!b.all && !b.ids?.length) return reply.status(400).send({ error: 'nothing_to_delete' });
    const user = req.user!;
    const r = await db.execute(sql`
      delete from notification where user_id = ${user.id}
      ${b.all ? sql`` : sql`and id in (${sql.join(b.ids!.map((i) => sql`${i}`), sql`, `)})`}`);
    return { deleted: r.rowCount ?? 0 };
  });

  /**
   * Hot deals of the last 72 h that are still listed. Premium only; free users get the count,
   * so the app can show what they are missing.
   */
  app.get('/hot-deals', { preHandler: auth }, async (req) => {
    const user = req.user!;
    const deals = await db.execute<{ listing_id: string; card_id: string; created_at: string; diff_pct: number }>(sql`
      select h.listing_id, h.card_id, h.created_at, h.diff_pct from hot_deal h join listing l on l.id = h.listing_id
      where h.created_at > now() - make_interval(hours => ${HOT_DEAL_WINDOW_H})
        and l.ended_at is null and l.last_seen_at > now() - interval '24 hours'
      order by h.created_at desc limit 100`);
    const premium = PREMIUM.has(user.plan);
    if (!premium) {
      const best = deals.rows.reduce((m, d) => Math.min(m, d.diff_pct), 0);
      return { locked: true, count: deals.rows.length, bestDiffPct: deals.rows.length ? Math.round(best) : null, items: [] };
    }
    const fx = await getLatestRates(db);
    const views = await getListings(db, [...new Set(deals.rows.map((d) => d.card_id))], {
      displayCurrency: user.displayCurrency, rates: fx.rates, deliveryCountry: user.country, landed: cfg.landed, limit: 1000,
    });
    const byId = new Map(views.map((v) => [v.id, v]));
    const items = deals.rows.flatMap((d) => {
      const v = byId.get(d.listing_id);
      return v ? [{ ...v, foundAt: new Date(d.created_at).toISOString() }] : [];
    });
    return { locked: false, count: items.length, currency: user.displayCurrency, items };
  });

  app.post('/push-tokens', { preHandler: auth }, async (req) => {
    const b = z.object({
      token: z.string().regex(/^(Exponent|Expo)PushToken\[.+\]$/),
      platform: z.enum(['ios', 'android']).optional(),
      deviceLabel: z.string().max(100).optional(),
    }).parse(req.body);
    // a device belongs to whoever signed in on it last
    await db.insert(pushToken).values({ userId: req.user!.id, token: b.token, platform: b.platform, deviceLabel: b.deviceLabel })
      .onConflictDoUpdate({ target: pushToken.token, set: { userId: req.user!.id, platform: b.platform, revokedAt: null, lastUsedAt: sql`now()` } });
    return { ok: true };
  });

  app.delete('/push-tokens', { preHandler: auth }, async (req) => {
    const { token } = z.object({ token: z.string() }).parse(req.body);
    await db.execute(sql`update push_token set revoked_at = now() where token = ${token} and user_id = ${req.user!.id}`);
    return { ok: true };
  });
}
