import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { createDb } from '@tcg/db';
import { syncProducts, warmUpImageModel } from '@tcg/services';
import { buildApp } from './app.js';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

const { db } = createDb();
const app = await buildApp(db);
// sealed products derive from the stored sets (the worker does the same): the app works without the worker too
await syncProducts(db).catch((err) => app.log.warn({ err: String(err) }, 'sealed product sync failed'));
// the card-photo model loads in the background, so the first scan doesn't wait for the download
void warmUpImageModel().then(() => app.log.info('image model ready')).catch((err) => app.log.warn({ err: String(err) }, 'image model warm-up failed'));
await app.listen({ port: Number(process.env.API_PORT ?? 4000), host: '0.0.0.0' });
