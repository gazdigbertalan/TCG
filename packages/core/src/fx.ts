/** EUR-based rates: 1 EUR = rates[CUR] CUR. */
export type FxRates = Record<string, number>;

/** Currencies prices can be shown in: the euro, every other European currency the ECB publishes, USD. */
export const DISPLAY_CURRENCIES = ['EUR', 'HUF', 'PLN', 'CZK', 'RON', 'SEK', 'DKK', 'NOK', 'CHF', 'GBP', 'USD'] as const;
export type DisplayCurrency = (typeof DISPLAY_CURRENCIES)[number];

/** Home currency of each country we serve; everything else (incl. the euro area) → EUR. */
const COUNTRY_CURRENCY: Record<string, DisplayCurrency> = {
  HU: 'HUF', PL: 'PLN', CZ: 'CZK', RO: 'RON', SE: 'SEK', DK: 'DKK', NO: 'NOK', CH: 'CHF', LI: 'CHF', GB: 'GBP', US: 'USD',
};
export const currencyForCountry = (country: string | null | undefined): DisplayCurrency =>
  (country && COUNTRY_CURRENCY[country.toUpperCase()]) || 'EUR';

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

/** Plain-text money for notifications: "€1,234.50", "125 000 Ft", "1 234,50 zł" (in the reader's language when given). */
export function formatPlain(value: number, currency: string, lang?: string): string {
  const digits = currency === 'HUF' || currency === 'JPY' ? 0 : 2;
  const locale = lang && lang !== 'en' ? lang : currency === 'HUF' ? 'hu-HU' : 'en-GB';
  const opts = { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits, maximumFractionDigits: digits } as const;
  try {
    return new Intl.NumberFormat(locale, opts).format(value);
  } catch {
    return new Intl.NumberFormat('en-GB', opts).format(value);
  }
}
