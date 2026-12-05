/** EUR-based rates: 1 EUR = rates[CUR] CUR. */
export type FxRates = Record<string, number>;

export const DISPLAY_CURRENCIES = ['EUR', 'HUF', 'USD', 'GBP'] as const;
export type DisplayCurrency = (typeof DISPLAY_CURRENCIES)[number];

/** Convert between any two currencies the rate table knows; null if one is missing. */
export function convert(value: number, from: string, to: string, rates: FxRates): number | null {
  if (from === to) return value;
  const f = rates[from];
  const t = rates[to];
  if (!f || !t) return null;
  return (value / f) * t;
}

/** Round for display: whole forints, cents otherwise. */
export const roundMoney = (v: number, currency: string) => (currency === 'HUF' || currency === 'JPY' ? Math.round(v) : Math.round(v * 100) / 100);

/** Plain-text money for notifications: "€1,234.50", "125 000 Ft". */
export function formatPlain(value: number, currency: string): string {
  const digits = currency === 'HUF' || currency === 'JPY' ? 0 : 2;
  const locale = currency === 'HUF' ? 'hu-HU' : 'en-GB';
  return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}
