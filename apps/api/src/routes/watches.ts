import { DISPLAY_CURRENCIES, GRADERS } from '@tcg/core';
import { sql, watch, type Db } from '@tcg/db';
import { getCardListings, getLatestRates, watchMatches, type ListingsConfig, type WatchQuery } from '@tcg/services';
import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';

const FREE_WATCH_LIMIT = Number(process.env.FREE_WATCH_LIMIT ?? 5);

const Body = z.object({
  cardId: z.uuid(),
  grading: z.enum(['all', 'raw', 'graded']).default('all'),
  grader: z.enum(GRADERS).nullish(),
  minGrade: z.number().min(1).max(10).nullish(),
  targetPrice: z.number().positive().max(10_000_000).nullish(),
  targetCurrency: z.enum(DISPLAY_CURRENCIES).nullish(),
  notifyUnderpriced: z.boolean().default(true),
  /** price-cut alert threshold, % */
  dropPct: z.number().min(5).max(90).nullish(),
}).strict();

// no defaults here: an absent field means "keep"
const Patch = z.object({
  grading: z.enum(['all', 'raw', 'graded']).optional(),
  grader: z.enum(GRADERS).nullish(),
  minGrade: z.number().min(1).max(10).nullish(),
  targetPrice: z.number().positive().max(10_000_000).nullish(),
  targetCurrency: z.enum(DISPLAY_CURRENCIES).nullish(),
  notifyUnderpriced: z.boolean().optional(),
  dropPct: z.number().min(5).max(90).nullish(),
}).strict();

const toQuery = (b: { grading?: string; grader?: string | null; minGrade?: number | null }): WatchQuery => ({
  grading: (b.grader || b.minGrade != null ? 'graded' : b.grading ?? 'all') as WatchQuery['grading'],
  grader: b.grader ?? null,
  minGrade: b.minGrade ?? null,
});

export async function watchRoutes(app: FastifyInstance, db: Db, auth: preHandlerHookHandler, cfg: ListingsConfig) {
  /** The user's watches with the cheapest matching listing and the best deal right now. */
  app.get('/watches', { preHandler: auth }, async (req) => {
    const { cardId } = z.object({ cardId: z.uuid().optional() }).parse(req.query);
    const user = req.user!;
    const rows = await db.execute<Record<string, unknown>>(sql`
      select w.id, w.card_id, w.query, w.target_price, w.target_currency, w.notify_underpriced, w.drop_pct, w.created_at,
             c.name, c.number, c.image_url, s.name as set_name, s.official_count
      from watch w join card c on c.id = w.card_id join card_set s on s.id = c.set_id
      where w.user_id = ${user.id} and w.active ${cardId ? sql`and w.card_id = ${cardId}` : sql``}
      order by w.created_at desc`);
    const fx = await getLatestRates(db);
    const items = await Promise.all(rows.rows.map(async (w) => {
      const query = (w.query ?? {}) as WatchQuery;
      const views = (await getCardListings(db, w.card_id as string, {
        displayCurrency: user.displayCurrency, rates: fx.rates, deliveryCountry: user.country, landed: cfg.landed, limit: 1000,
      })).filter((v) => watchMatches(query, v));
      const lowest = views[0] ?? null; // views come cheapest first
      const best = views.filter((v) => v.deal).sort((a, b) => a.deal!.diffPct - b.deal!.diffPct)[0] ?? null;
      return {
        id: w.id,
        cardId: w.card_id,
        query,
        targetPrice: w.target_price != null ? Number(w.target_price) : null,
        targetCurrency: w.target_currency ? String(w.target_currency).trim() : null,
        notifyUnderpriced: w.notify_underpriced,
        dropPct: w.drop_pct != null ? Number(w.drop_pct) : null,
        createdAt: w.created_at,
        card: { name: w.name, number: w.number, imageUrl: w.image_url, setName: w.set_name, setOfficialCount: w.official_count },
        listingCount: views.length,
        lowest: lowest?.converted ? { total: lowest.converted.total ?? lowest.converted.price, currency: lowest.converted.currency, grade: lowest.gradeKey } : null,
        bestDeal: best ? { diffPct: best.deal!.diffPct, label: best.deal!.label, grade: best.gradeKey } : null,
      };
    }));
    return { limit: user.plan === 'free' ? FREE_WATCH_LIMIT : null, items };
  });

  app.post('/watches', { preHandler: auth }, async (req, reply) => {
    const b = Body.parse(req.body);
    const user = req.user!;
    if (user.plan === 'free') {
      const n = await db.execute<{ n: number }>(sql`select count(*)::int as n from watch where user_id = ${user.id} and active`);
      if (n.rows[0]!.n >= FREE_WATCH_LIMIT) return reply.status(403).send({ error: 'plan_limit', limit: FREE_WATCH_LIMIT });
    }
    const exists = await db.execute(sql`select 1 from card where id = ${b.cardId}`);
    if (!exists.rows.length) return reply.status(404).send({ error: 'not_found' });
    const query = toQuery(b);
    const [row] = await db.insert(watch).values({
      userId: user.id, kind: 'card', cardId: b.cardId, query: query as Record<string, unknown>,
      queryHash: `${b.cardId}|${query.grading}|${query.grader ?? ''}|${query.minGrade ?? ''}`,
      targetPrice: b.targetPrice != null ? b.targetPrice.toFixed(2) : null,
      targetCurrency: b.targetPrice != null ? b.targetCurrency ?? user.displayCurrency : null,
      notifyUnderpriced: b.notifyUnderpriced,
      dropPct: b.dropPct ?? null,
    }).returning({ id: watch.id });
    return reply.status(201).send({ id: row!.id });
  });

  app.patch('/watches/:id', { preHandler: auth }, async (req, reply) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const b = Patch.parse(req.body);
    const cur = await db.execute<Record<string, unknown>>(sql`select query from watch where id = ${id} and user_id = ${req.user!.id} and active`);
    if (!cur.rows.length) return reply.status(404).send({ error: 'not_found' });
    const old = cur.rows[0]!.query as WatchQuery;
    const touchesGrade = 'grading' in b || 'grader' in b || 'minGrade' in b;
    const query = touchesGrade ? toQuery({ ...old, ...b }) : old;
    await db.execute(sql`
      update watch set
        query = ${JSON.stringify(query)}::jsonb,
        target_price = ${'targetPrice' in b ? (b.targetPrice != null ? b.targetPrice.toFixed(2) : null) : sql`target_price`},
        target_currency = ${'targetPrice' in b ? (b.targetPrice != null ? b.targetCurrency ?? req.user!.displayCurrency : null) : sql`target_currency`},
        notify_underpriced = ${b.notifyUnderpriced ?? sql`notify_underpriced`},
        drop_pct = ${'dropPct' in b ? b.dropPct ?? null : sql`drop_pct`}
      where id = ${id}`);
    return { ok: true };
  });

  app.delete('/watches/:id', { preHandler: auth }, async (req, reply) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const r = await db.execute(sql`delete from watch where id = ${id} and user_id = ${req.user!.id}`);
    if (!r.rowCount) return reply.status(404).send({ error: 'not_found' });
    return { ok: true };
  });
}
