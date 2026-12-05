/**
 * One-off catalog sync without Redis.
 *   pnpm sync:catalog                    # all sets + enrich first batch
 *   pnpm sync:catalog --sets sv03.5,base1 --enrich 300
 *   pnpm sync:catalog --enrich-only --enrich 2000
 */
import { TcgdexCatalogSource } from '@tcg/connectors';
import { createDb } from '@tcg/db';
import { parseArgs } from 'node:util';
import { env, log } from '../env.js';
import { enrichCards, syncSets } from '../jobs/catalog.js';

const { values } = parseArgs({
  options: {
    sets: { type: 'string' },
    enrich: { type: 'string' },
    'enrich-only': { type: 'boolean', default: false },
  },
});

const { db, pool } = createDb(env.databaseUrl);
const source = new TcgdexCatalogSource({ lang: env.tcgdexLang });
try {
  if (!values['enrich-only']) {
    await syncSets(db, source, log, { only: values.sets?.split(',').map((s) => s.trim()) });
  }
  const limit = Number(values.enrich ?? env.enrichBatch);
  if (limit > 0) await enrichCards(db, source, log, { limit });
} finally {
  await pool.end();
}
