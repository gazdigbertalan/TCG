import { printingGroup } from '@tcg/core';
import { matchReport, sql, type Db } from '@tcg/db';
import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';

/** Reports one user may send in a day: plenty for a tester, little for a script. */
export const REPORTS_PER_DAY = 100;

const Body = z.object({ reason: z.enum(['wrong_card', 'wrong_printing', 'wrong_grade']) }).strict();

export async function reportRoutes(app: FastifyInstance, db: Db, auth: preHandlerHookHandler) {
  /** "Not this card": the listing is on the wrong card, printing or grade. One report per user and listing (the last reason wins). */
  app.post('/listings/:id/report', { preHandler: auth }, async (req, reply) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const { reason } = Body.parse(req.body);
    const user = req.user!;
    const today = await db.execute<{ n: number }>(sql`
      select count(*)::int as n from match_report where user_id = ${user.id} and created_at > now() - interval '1 day'`);
    if ((today.rows[0]?.n ?? 0) >= REPORTS_PER_DAY) return reply.status(429).send({ error: 'too_many_reports' });
    const r = await db.execute<{ id: string; title: string; card_id: string | null; grade_key: string; card_name: string | null }>(sql`
      select l.id, l.title, l.card_id, l.grade_key, c.name as card_name
      from listing l left join card c on c.id = l.card_id where l.id = ${id}`);
    const l = r.rows[0];
    if (!l) return reply.status(404).send({ error: 'not_found' });
    const printing = printingGroup(l.title, l.card_name ?? undefined);
    await db.insert(matchReport).values({ userId: user.id, listingId: l.id, cardId: l.card_id, title: l.title, gradeKey: l.grade_key, printing, reason })
      .onConflictDoUpdate({ target: [matchReport.userId, matchReport.listingId], set: { reason, createdAt: sql`now()` } });
    return reply.status(201).send({ ok: true });
  });
}
