import type { Db } from '@tcg/db';
import { hotDealConfigFromEnv, runAlertScan, sendPendingPushes, type ListingsConfig } from '@tcg/services';
import type { Logger } from 'pino';
import { env } from '../env.js';

/** Cards per run so that the scanner stays within the daily eBay call budget. */
export function cardsPerRun(cfg: ListingsConfig): number {
  const runsPerDay = (24 * 60) / env.alertsEveryMin;
  return Math.max(1, Math.floor(env.ebayDailyCallBudget / runsPerDay / cfg.marketplaces.length));
}

export async function alertsJob(db: Db, cfg: ListingsConfig, log: Logger) {
  const scan = await runAlertScan(db, cfg, {
    cardsPerRun: cardsPerRun(cfg),
    hotListSize: env.hotListSize,
    watchedEveryMin: env.watchedEveryMin,
    hot: hotDealConfigFromEnv(),
  }, log);
  const push = await sendPendingPushes(db);
  return { ...scan, push };
}
