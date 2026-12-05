import { convert, roundMoney, type FxRates } from './fx.js';

/** EU member states (VAT area). GB is outside since 2021. */
export const EU_COUNTRIES = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE',
  'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
] as const;

/** Standard VAT rates (%) of EU member states. */
export const VAT_RATES: Record<string, number> = {
  AT: 20, BE: 21, BG: 20, HR: 25, CY: 19, CZ: 21, DK: 25, EE: 24, FI: 25.5, FR: 20, DE: 19, GR: 24, HU: 27, IE: 23,
  IT: 22, LV: 21, LT: 21, LU: 17, MT: 18, NL: 21, PL: 23, PT: 23, RO: 21, SK: 23, SI: 22, ES: 21, SE: 25,
};

const MARKET_COUNTRY: Record<string, string> = { ebay_us: 'US', ebay_gb: 'GB', ebay_de: 'DE', ebay_fr: 'FR', ebay_it: 'IT', ebay_es: 'ES', ebay_nl: 'NL' };

export const isEu = (country: string | null | undefined) => !!country && (EU_COUNTRIES as readonly string[]).includes(country);

export interface LandedConfig {
  /** Customs duty on the goods + shipping value, %. Single trading cards are generally 0% in the EU. */
  dutyPct: number;
  /** Courier / post customs clearance fee for imports above the IOSS limit, EUR. */
  clearanceFeeEur: number;
  /** Goods value up to which eBay collects VAT at checkout (IOSS), EUR. */
  iossLimitEur: number;
}

export const DEFAULT_LANDED: LandedConfig = { dutyPct: 0, clearanceFeeEur: 10, iossLimitEur: 150 };

/**
 * eu      — seller ships from inside the EU: no import charges
 * ioss    — from outside the EU, goods ≤ €150: eBay adds the buyer's VAT at checkout
 * import  — from outside the EU, goods > €150: VAT (+ duty) and a clearance fee are paid on delivery
 * unknown — we cannot estimate (buyer outside the EU, or no FX rate)
 */
export type ImportRegime = 'eu' | 'ioss' | 'import' | 'unknown';

export interface LandedInput {
  price: number;
  shipping: number | null;
  currency: string;
  itemCountry: string | null;
  marketplace?: string;
  deliveryCountry: string;
}

export interface LandedCost {
  regime: ImportRegime;
  fromCountry: string | null;
  vatRate: number;
  vat: number;
  duty: number;
  fees: number;
  /** price + shipping + vat + duty + fees, in `currency` */
  total: number;
  currency: string;
  /** false: shipping unknown, total covers the item price only */
  shippingKnown: boolean;
}

/**
 * Estimated cost of getting the item to the buyer's door, in `displayCurrency`.
 * An estimate: carriers' fees vary and some sellers already include VAT.
 */
export function landedCost(
  l: LandedInput, displayCurrency: string, rates: FxRates, cfg: LandedConfig = DEFAULT_LANDED,
): LandedCost | null {
  const priceEur = convert(l.price, l.currency, 'EUR', rates);
  const shipEur = l.shipping != null ? convert(l.shipping, l.currency, 'EUR', rates) : 0;
  if (priceEur == null || shipEur == null) return null;
  const from = l.itemCountry ?? (l.marketplace ? MARKET_COUNTRY[l.marketplace] ?? null : null);
  const to = l.deliveryCountry;
  const base = priceEur + shipEur;

  let regime: ImportRegime;
  let vatRate = 0, vat = 0, duty = 0, fees = 0;
  if (!isEu(to) || !from) regime = 'unknown';
  else if (isEu(from)) regime = 'eu';
  else {
    vatRate = VAT_RATES[to] ?? 0;
    if (priceEur <= cfg.iossLimitEur) {
      regime = 'ioss';
      vat = base * vatRate / 100;
    } else {
      regime = 'import';
      duty = base * cfg.dutyPct / 100;
      vat = (base + duty) * vatRate / 100;
      fees = cfg.clearanceFeeEur;
    }
  }

  const out = (eur: number) => roundMoney(convert(eur, 'EUR', displayCurrency, rates) ?? NaN, displayCurrency);
  const total = out(base + vat + duty + fees);
  if (Number.isNaN(total)) return null;
  return {
    regime, fromCountry: from, vatRate,
    vat: out(vat), duty: out(duty), fees: out(fees), total,
    currency: displayCurrency, shippingKnown: l.shipping != null,
  };
}
