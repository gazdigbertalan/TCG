export type DealLabel = 'underpriced' | 'fair' | 'overpriced';

export interface DealThresholds {
  /** at or below this difference the listing is underpriced, e.g. -0.15 = 15 % under market */
  under: number;
  over: number;
}

export const DEFAULT_DEAL: DealThresholds = { under: -0.15, over: 0.15 };

/** Compare a price with a market reference (same currency). diffPct: -23 = 23 % under market. */
export function rateDeal(price: number, reference: number, t: DealThresholds = DEFAULT_DEAL): { diffPct: number; label: DealLabel } | null {
  if (!(reference > 0) || !(price > 0)) return null;
  const diff = price / reference - 1;
  return {
    diffPct: Math.round(diff * 100),
    label: diff <= t.under ? 'underpriced' : diff >= t.over ? 'overpriced' : 'fair',
  };
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
