import { store } from './storage';

const KEY = 'welcome_seen_v1';

/** Whether the first-run walkthrough was shown on this device. */
export async function hasSeenWelcome(): Promise<boolean> {
  try { return (await store.get(KEY)) === '1'; } catch { return true; }
}

export async function markWelcomeSeen(): Promise<void> {
  try { await store.set(KEY, '1'); } catch { /* shown again next time: harmless */ }
}
