import { createDb } from '@tcg/db';
import { syncFxRates } from '@tcg/services';
import { env, log } from '../env.js';

const { db, pool } = createDb(env.databaseUrl);
try {
  const fx = await syncFxRates(db);
  log.info({ date: fx.date, EUR_HUF: fx.rates.HUF, EUR_USD: fx.rates.USD, EUR_GBP: fx.rates.GBP }, 'fx: rates stored');
} finally {
  await pool.end();
}
