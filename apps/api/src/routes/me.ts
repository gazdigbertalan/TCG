import { dealLabelsOn } from '@tcg/services';
import { DISPLAY_CURRENCIES } from '@tcg/core';
import { UI_LANGUAGES } from '@tcg/services';
import { appUser, eq, sql, type Db } from '@tcg/db';
import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';

const Patch = z.object({
  displayCurrency: z.enum(DISPLAY_CURRENCIES).optional(),
  country: z.string().length(2).toUpperCase().optional(),
  locale: z.enum(UI_LANGUAGES).optional(),
}).strict();

export async function meRoutes(app: FastifyInstance, db: Db, auth: preHandlerHookHandler) {
  app.get('/me', { preHandler: auth }, async (req) => ({ user: req.user, features: { dealLabels: dealLabelsOn() } }));

  /** Account deletion (Google Play requires it in the app): the user row and, by cascade, watches, alerts,
   *  notifications, push tokens, collection and reports. The sign-in account itself is deleted by the app. */
  app.delete('/me', { preHandler: auth }, async (req) => {
    await db.delete(appUser).where(eq(appUser.id, req.user!.id));
    return { deleted: true };
  });

  app.patch('/me', { preHandler: auth }, async (req) => {
    const body = Patch.parse(req.body);
    const [row] = await db.update(appUser).set({ ...body, updatedAt: sql`now()` }).where(eq(appUser.id, req.user!.id)).returning();
    return {
      user: { ...req.user!, displayCurrency: row!.displayCurrency.trim(), country: row!.country.trim(), locale: row!.locale },
    };
  });
}
