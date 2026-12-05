import { sql, waitlist, type Db } from '@tcg/db';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

const Body = z.object({
  email: z.email().max(200).transform((e) => e.toLowerCase()),
  planInterest: z.enum(['free', 'pro', 'dealer']).optional(),
  country: z.string().length(2).toUpperCase().optional(),
  source: z.string().max(100).optional(),
});

export async function waitlistRoutes(app: FastifyInstance, db: Db) {
  app.post('/waitlist', async (req, reply) => {
    const body = Body.parse(req.body);
    await db.insert(waitlist).values(body).onConflictDoUpdate({
      target: waitlist.email,
      set: { planInterest: sql`coalesce(excluded.plan_interest, ${waitlist.planInterest})` },
    });
    return reply.status(201).send({ ok: true });
  });
}
