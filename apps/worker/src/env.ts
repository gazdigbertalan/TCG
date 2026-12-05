import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import pino from 'pino';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

export const env = {
  databaseUrl: process.env.DATABASE_URL!,
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  tcgdexLang: process.env.TCGDEX_LANG ?? 'en',
  enrichBatch: Number(process.env.CATALOG_ENRICH_BATCH ?? 500),
};

export const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });
