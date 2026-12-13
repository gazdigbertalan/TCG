import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import pino from 'pino';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

const num = (k: string, d: number) => (process.env[k] ? Number(process.env[k]) : d);

export const env = {
  databaseUrl: process.env.DATABASE_URL!,
  /** Empty or unreachable → the worker runs its own simple in-process scheduler */
  redisUrl: process.env.REDIS_URL ?? '',
  tcgdexLang: process.env.TCGDEX_LANG ?? 'en',
  // each card once a day (staler than 24 h) whatever the batch: a larger batch only catches up sooner
  enrichBatch: num('CATALOG_ENRICH_BATCH', 2000),
  /** How often the alert scanner runs, minutes */
  alertsEveryMin: num('ALERTS_EVERY_MIN', 10),
  /** eBay calls the scanner may spend per day (the app's own searches come on top) */
  ebayDailyCallBudget: num('EBAY_DAILY_CALL_BUDGET', 3000),
  /** Valuable cards scanned for hot deals besides watched ones */
  hotListSize: num('HOT_LIST_SIZE', 300),
  /** cards embedded per run for the image scanner (0 turns it off) */
  embedBatch: num('EMBED_BATCH', 400),
  watchedEveryMin: num('WATCHED_SCAN_EVERY_MIN', 30),
};

export const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });
