import { DISPLAY_CURRENCIES, parseScanText } from '@tcg/core';
import { scanDebug, sql, type Db } from '@tcg/db';
import {
  addToCollection, collectionCount, FREE_COLLECTION_LIMIT, getCollection, getLatestRates, matchImage, matchImageMulti, warmUpImageModel, matchScan, rerankByText,
} from '@tcg/services';
import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';

const GradeKey = z.string().regex(/^(raw|(PSA|BGS|CGC|SGC|TAG|ACE):\d+(\.\d)?)$/);
const Condition = z.enum(['nm', 'lp', 'played']);
const Money = z.number().positive().max(10_000_000);

const Add = z.object({
  cardId: z.uuid(),
  gradeKey: GradeKey.default('raw'),
  condition: Condition.nullish(),
  quantity: z.number().int().min(1).max(99).default(1),
  purchasePrice: Money.nullish(),
  purchaseCurrency: z.enum(DISPLAY_CURRENCIES).nullish(),
}).strict();

const Patch = z.object({
  quantity: z.number().int().min(1).max(999).optional(),
  condition: Condition.optional(),
  purchasePrice: Money.nullish(),
  purchaseCurrency: z.enum(DISPLAY_CURRENCIES).nullish(),
}).strict();

export async function collectionRoutes(app: FastifyInstance, db: Db, auth: preHandlerHookHandler) {
  /**
   * Match the text a phone read from a card photo (on-device OCR) to catalog cards.
   * Open to everyone: scanning is how new users meet the app.
   */
  app.post('/scan/match', async (req) => {
    const b = z.object({ lines: z.array(z.string().max(300)).min(1).max(120), limit: z.number().int().min(1).max(10).default(3) }).parse(req.body);
    const parsed = parseScanText(b.lines);
    return { parsed, ...(await matchScan(db, parsed, b.limit)) };
  });

  /**
   * Match a photo of a card (cropped to the card, JPEG, base64) by how it looks; OCR lines, when sent, break ties.
   * The photo is only used for this answer and never stored. Open to everyone, like the text match.
   */
  app.post('/scan/image', { bodyLimit: 2 * 1024 * 1024 }, async (req, reply) => {
    const b = z.object({
      image: z.string().min(100).max(1_900_000),
      lines: z.array(z.string().max(300)).max(120).default([]),
      limit: z.number().int().min(1).max(10).default(3),
      // camera shots are the scan frame with a margin; gallery pictures are not (older builds send camera shots only)
      framed: z.boolean().default(true),
    }).parse(req.body);
    const image = Buffer.from(b.image, 'base64');
    const parsed = b.lines.length ? parseScanText(b.lines) : null;
    const t0 = Date.now();
    try {
      const m = await matchImage(db, image, parsed, { limit: b.limit, framed: b.framed });
      const ms = Date.now() - t0;
      req.log.info({ ms, framed: b.framed, bytes: image.length, similarity: m.similarity }, 'image scan');
      // via: which matcher answered (the app logs it, so a text-only fallback is visible in tests)
      return { parsed, ...m, via: 'image' as const, ms };
    } catch (e) {
      req.log.warn({ err: e instanceof Error ? e.message : String(e), ms: Date.now() - t0 }, 'image scan failed');
      // the model could not run: the text match is the fallback
      if (parsed) return { parsed, ...(await matchScan(db, parsed, b.limit)), via: 'text' as const, ms: Date.now() - t0 };
      return reply.status(503).send({ error: 'image_scan_unavailable' });
    }
  });

  /**
   * Every card in a gallery picture (a binder page, cards laid out on a table), each matched by how it looks.
   * A picture of one card gets the single gallery match (with the text). The photo is never stored.
   */
  app.post('/scan/image-multi', { bodyLimit: 5 * 1024 * 1024 }, async (req, reply) => {
    const b = z.object({
      image: z.string().min(100).max(4_800_000),
      lines: z.array(z.string().max(300)).max(120).default([]),
      limit: z.number().int().min(1).max(50).default(3),
      /** the app's test mode: keep the picture 7 days to look into a wrong recognition (see scan_debug) */
      debug: z.boolean().default(false),
    }).parse(req.body);
    const image = Buffer.from(b.image, 'base64');
    const parsed = b.lines.length ? parseScanText(b.lines) : null;
    // keeping the test picture must not cost the scan itself (a full database, …)
    const debugId = b.debug
      ? await db.insert(scanDebug).values({ image: b.image }).returning({ id: scanDebug.id })
        .then((r) => r[0]?.id, (err: unknown) => { req.log.warn({ err: String(err).slice(0, 300) }, 'scan debug picture not kept'); return undefined; })
      : undefined;
    const t0 = Date.now();
    try {
      const cards = await matchImageMulti(db, image, parsed, { limit: b.limit });
      const ms = Date.now() - t0;
      req.log.info({ ms, cards: cards.length, bytes: image.length, debugId }, 'multi-card image scan');
      return { parsed, cards, via: 'image' as const, ms, debugId };
    } catch (e) {
      req.log.warn({ err: e instanceof Error ? e.message : String(e), ms: Date.now() - t0 }, 'multi-card image scan failed');
      if (parsed) return { parsed, cards: [{ ...(await matchScan(db, parsed, b.limit)), quad: [] }], via: 'text' as const, ms: Date.now() - t0 };
      return reply.status(503).send({ error: 'image_scan_unavailable' });
    }
  });

  /**
   * One card of a binder page, read by the phone (its own cut-out, on-device OCR): the text decides among that
   * card's picture guesses. Only text and catalog ids come in; nothing is stored.
   */
  app.post('/scan/rerank', async (req) => {
    const b = z.object({
      ids: z.array(z.uuid()).min(1).max(50),
      lines: z.array(z.string().max(300)).max(120).default([]),
      /** the card cut out of the page (JPEG, base64): picks the printing when the text names a card the guesses miss */
      image: z.string().min(100).max(400_000).optional(),
    }).parse(req.body);
    return rerankByText(db, b.ids, b.lines, b.image ? Buffer.from(b.image, 'base64') : undefined);
  });

  /** The scanner screen calls this when it opens: the image model loads while the user aims or picks a photo. */
  app.post('/scan/warm', async () => {
    void warmUpImageModel().catch((err) => app.log.warn({ err: String(err) }, 'image model warm-up failed'));
    return { ok: true };
  });

  app.get('/collection', { preHandler: auth }, async (req) => {
    const { currency } = z.object({ currency: z.enum(DISPLAY_CURRENCIES).optional() }).parse(req.query);
    const user = req.user!;
    const fx = await getLatestRates(db);
    return getCollection(db, user.id, currency ?? user.displayCurrency, fx.rates, user.plan);
  });

  app.post('/collection', { preHandler: auth }, async (req, reply) => {
    const b = Add.parse(req.body);
    const user = req.user!;
    if (user.plan === 'free' && (await collectionCount(db, user.id)) + b.quantity > FREE_COLLECTION_LIMIT) {
      return reply.status(403).send({ error: 'plan_limit', limit: FREE_COLLECTION_LIMIT });
    }
    const exists = await db.execute(sql`select 1 from card where id = ${b.cardId}`);
    if (!exists.rows.length) return reply.status(404).send({ error: 'not_found' });
    const id = await addToCollection(db, user.id, {
      cardId: b.cardId, gradeKey: b.gradeKey, condition: b.condition ?? null, quantity: b.quantity,
      purchasePrice: b.purchasePrice ?? null, purchaseCurrency: b.purchasePrice != null ? b.purchaseCurrency ?? user.displayCurrency : null,
    });
    return reply.status(201).send({ id });
  });

  app.patch('/collection/:id', { preHandler: auth }, async (req, reply) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const b = Patch.parse(req.body);
    const user = req.user!;
    const cur = await db.execute<{ grade_key: string }>(sql`select grade_key from collection_item where id = ${id} and user_id = ${user.id}`);
    if (!cur.rows.length) return reply.status(404).send({ error: 'not_found' });
    if (b.quantity != null && user.plan === 'free' && (await collectionCount(db, user.id, id)) + b.quantity > FREE_COLLECTION_LIMIT) {
      return reply.status(403).send({ error: 'plan_limit', limit: FREE_COLLECTION_LIMIT });
    }
    const raw = cur.rows[0]!.grade_key === 'raw';
    const price = 'purchasePrice' in b ? (b.purchasePrice != null ? b.purchasePrice.toFixed(2) : null) : undefined;
    try {
      await db.execute(sql`
      update collection_item set
        quantity = ${b.quantity ?? sql`quantity`},
        condition = ${raw && b.condition ? sql`${b.condition}::card_condition` : sql`condition`},
        purchase_price = ${price === undefined ? sql`purchase_price` : sql`${price}::numeric`},
        purchase_currency = ${price === undefined ? sql`purchase_currency` : price === null ? null : b.purchaseCurrency ?? user.displayCurrency},
        updated_at = now()
      where id = ${id}`);
    } catch (e) {
      // the same card in that condition is already a row of its own
      if ((e as { code?: string; cause?: { code?: string } }).code === '23505' || (e as { cause?: { code?: string } }).cause?.code === '23505') {
        return reply.status(409).send({ error: 'duplicate' });
      }
      throw e;
    }
    return { ok: true };
  });

  app.delete('/collection/:id', { preHandler: auth }, async (req, reply) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const r = await db.execute(sql`delete from collection_item where id = ${id} and user_id = ${req.user!.id}`);
    if (!r.rowCount) return reply.status(404).send({ error: 'not_found' });
    return { ok: true };
  });
}
