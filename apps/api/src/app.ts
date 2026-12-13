import cors from '@fastify/cors';
import { sql, type Db } from '@tcg/db';
import Fastify from 'fastify';
import { ZodError } from 'zod';
import { cardRoutes } from './routes/cards.js';
import { reportRoutes } from './routes/reports.js';
import { waitlistRoutes } from './routes/waitlist.js';
import { listingRoutes } from './routes/listings.js';
import { listingsConfigFromEnv, scanModelStatus, type ListingsConfig } from '@tcg/services';
import { authConfigFromEnv, requireUser, type AuthConfig } from './auth.js';
import { meRoutes } from './routes/me.js';
import { watchRoutes } from './routes/watches.js';
import { alertRoutes } from './routes/alerts.js';
import { collectionRoutes } from './routes/collection.js';
import { productRoutes } from './routes/products.js';
import { priceCheckRoutes } from './routes/pricecheck.js';
import { ebayDeletionRoutes } from './routes/ebay-deletion.js';
import { legalRoutes } from './routes/legal.js';
import { siteRoutes } from './routes/site.js';

export async function buildApp(db: Db, opts: { logger?: boolean; listings?: ListingsConfig; auth?: AuthConfig } = {}) {
  const authCfg = opts.auth ?? await authConfigFromEnv();
  const listingsCfg = opts.listings ?? listingsConfigFromEnv();
  const app = Fastify({ logger: opts.logger ?? true });
  // browsers (web preview) preflight PATCH / DELETE; the native app is not subject to CORS
  await app.register(cors, { origin: true, methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'] });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) return reply.status(400).send({ error: 'invalid_request', issues: err.issues });
    if ((err as { statusCode?: number }).statusCode && (err as { statusCode: number }).statusCode < 500) return reply.send(err);
    app.log.error(err);
    return reply.status(500).send({ error: 'internal_error' });
  });

  if (authCfg.devUser) app.log.warn('auth: no CLERK_PUBLISHABLE_KEY, every request acts as the dev user');
  // the running version (Railway sets the commit it deployed): shows whether a push is live yet
  app.get('/health', async () => ({ ok: true, version: process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? null }));
  // picture matching: how much of the catalog each model covers (no user data)
  app.get('/health/scan', async () => scanModelStatus(db));
  // a test-mode picture by its id (a random uuid shown only in the tester's log), kept 7 days
  app.get<{ Params: { id: string } }>('/health/scan-debug/:id', async (req, reply) => {
    if (!/^[0-9a-f-]{36}$/.test(req.params.id)) return reply.status(404).send();
    const r = await db.execute<{ image: string }>(sql`select image from scan_debug where id = ${req.params.id}::uuid and created_at > now() - interval '7 days'`);
    if (!r.rows[0]) return reply.status(404).send();
    return reply.header('content-type', 'image/jpeg').send(Buffer.from(r.rows[0].image, 'base64'));
  });
  await ebayDeletionRoutes(app);
  await legalRoutes(app);
  await siteRoutes(app);
  await app.register(async (v1) => {
    await cardRoutes(v1, db);
    await waitlistRoutes(v1, db);
    await listingRoutes(v1, db, listingsCfg);
    const auth = requireUser(db, authCfg);
    await meRoutes(v1, db, auth);
    await watchRoutes(v1, db, auth, listingsCfg);
    await alertRoutes(v1, db, auth, listingsCfg);
    await collectionRoutes(v1, db, auth);
    await reportRoutes(v1, db, auth);
    await productRoutes(v1, db, listingsCfg);
    await priceCheckRoutes(v1, db, listingsCfg);
  }, { prefix: '/v1' });
  return app;
}
