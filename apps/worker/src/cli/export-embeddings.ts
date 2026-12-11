/**
 * Write a picture model's catalog embeddings to data/clip-<model>.bin.gz (shipped with the code; the worker loads
 * it at start, so the server does not compute them).   pnpm --filter @tcg/worker export:embeddings b16
 */
import { createDb } from '@tcg/db';
import { exportEmbeddings, type ScanModelKey } from '@tcg/services';
import { writeFileSync } from 'node:fs';
import { env } from '../env.js';

const k = (process.argv[2] ?? 'b16') as ScanModelKey;
const { db, pool } = createDb(env.databaseUrl);
const file = new URL(`../../../../data/clip-${k}.bin.gz`, import.meta.url);
const buf = await exportEmbeddings(db, k);
writeFileSync(file, buf);
console.log(`${file.pathname}: ${(buf.length / 1e6).toFixed(1)} MB`);
await pool.end();
