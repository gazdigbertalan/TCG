import { DISPLAY_CURRENCIES, EU_COUNTRIES } from '@tcg/core';
import type { Db } from '@tcg/db';
import { checkPrice, getLatestRates, type ListingsConfig } from '@tcg/services';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

const Body = z.object({
  /** the shared post, or the lines read from a screenshot joined with newlines */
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
   * "Is this a good price?" for a sale post shared to the app. Free for everyone; the post is read, not stored.
   */
  app.post('/price-check', async (req) => {
    const b = Body.parse(req.body);
    const fx = await getLatestRates(db);
    const result = await checkPrice(db, cfg, { text: b.text, cardId: b.cardId, gradeKey: b.gradeKey, price: b.price },
      { currency: b.currency, rates: fx.rates, country: b.country ?? cfg.deliveryCountry });
    return { currency: b.currency, fxDate: fx.date, ...result };
  });
}
