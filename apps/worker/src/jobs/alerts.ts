import type { Db } from '@tcg/db';
import { hotDealConfigFromEnv, runAlertScan, sendPendingPushes, type ListingsConfig } from '@tcg/services';
import type { Logger } from 'pino';
import { env } from '../env.js';

const runsPerDay = () => (24 * 60) / env.alertsEveryMin;
/** eBay calls per run so that the scanner stays within the daily call budget. */
export const callsPerRun = () => Math.max(1, Math.floor(env.ebayDailyCallBudget / runsPerDay()));
/** Most cards per run: one call per marketplace each (cards with several result pages use more, and the run stops when its calls are spent). */
export function cardsPerRun(cfg: ListingsConfig): number {
  return Math.max(1, Math.floor(callsPerRun() / cfg.marketplaces.length));
}

export async function alertsJob(db: Db, cfg: ListingsConfig, log: Logger) {
  const scan = await runAlertScan(db, cfg, {
    cardsPerRun: cardsPerRun(cfg),
    callsPerRun: callsPerRun(),
    hotListSize: env.hotListSize,
    watchedEveryMin: env.watchedEveryMin,
    hot: hotDealConfigFromEnv(),
  }, log);
  const push = await sendPendingPushes(db);
  return { ...scan, push };
}
