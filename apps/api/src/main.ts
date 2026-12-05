import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { createDb } from '@tcg/db';
import { buildApp } from './app.js';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

const { db } = createDb();
const app = await buildApp(db);
await app.listen({ port: Number(process.env.API_PORT ?? 4000), host: '0.0.0.0' });
