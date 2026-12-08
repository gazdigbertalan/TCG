import { DISPLAY_CURRENCIES, EU_COUNTRIES } from '@tcg/core';
import type { Db } from '@tcg/db';
import { checkPrice, type ListingsConfig } from '@tcg/services';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

const Body = z.object({
  /** the text, or the lines read from a screenshot joined with newlines */
  text: z.string().max(5000).default(''),
  /** chosen by the user after a first check: skip recognition */
  cardId: z.uuid().optional(),
  gradeKey: z.string().regex(/^(raw|[A-Z]{2,5}:\d{1,2}(\.5)?)$/).optional(),
  price: z.object({ value: z.number().positive().max(10_000_000), currency: z.string().length(3) }).optional(),
  currency: z.enum(DISPLAY_CURRENCIES).default('EUR'),
  country: z.enum(EU_COUNTRIES).optional(),
}).refine((b) => b.text.trim().length > 0 || b.cardId, { message: 'text or cardId required' });

export async function priceCheckRoutes(app: FastifyInstance, db: Db, cfg: ListingsConfig) {
  /**
   * Card identification from text: which card(s) and grade. No prices are compared; the text is read, not stored.
   * '/price-check' stays for app builds that still call it.
   */
  const identify = async (req: { body: unknown }) => {
    const b = Body.parse(req.body);
    const result = await checkPrice(db, cfg, { text: b.text, cardId: b.cardId, gradeKey: b.gradeKey });
    return { currency: b.currency, fxDate: null, ...result };
  };
  app.post('/identify', identify);
  app.post('/price-check', identify);
}
