import { useEffect, useState } from 'react';
import { getFormatLocale, getLang, tr } from '../i18n';

/** Money in the app's number format: "€209.20", "209,20 €", "408 241 Ft". */
export function formatMoney(value: number, currency: string, locale?: string) {
  const digits = currency === 'HUF' ? 0 : 2;
  // English formats forints as "HUF 408,241"; "408 241 Ft" is how everyone who pays in forints reads them
  locale ??= currency === 'HUF' && getLang() === 'en' ? 'hu-HU' : getFormatLocale();
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
  } catch {
    return `${value.toFixed(digits)} ${currency}`;
  }
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** "just now", "12m ago", "3h ago", "2d ago" in the app's language */
export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return tr('time.justNow');
  if (s < 3600) return tr('time.minutesAgo', { n: Math.floor(s / 60) });
  if (s < 86400) return tr('time.hoursAgo', { n: Math.floor(s / 3600) });
  return tr('time.daysAgo', { n: Math.floor(s / 86400) });
}

/** "3d left", "5h left", "12m left" until an auction ends */
export function timeLeft(endsAt: string | null): string | null {
  if (!endsAt) return null;
  const ms = new Date(endsAt).getTime() - Date.now();
  if (ms <= 0) return tr('time.ended');
  const h = Math.floor(ms / 3_600_000);
  if (h >= 48) return tr('time.daysLeft', { n: Math.floor(h / 24) });
  if (h >= 1) return tr('time.hoursLeft', { n: h });
  return tr('time.minutesLeft', { n: Math.max(1, Math.floor(ms / 60_000)) });
}

export const gradeLabel = (key: string) => (key === 'raw' ? tr('common.raw') : key === 'unknown' ? tr('common.graded') : key.replace(':', ' '));

/**
 * Shipping as a share of the item price, when it is high enough to note (≥ 50 %): on a cheap card the postage
 * can be most of what you pay. Null when shipping is unknown or small, or for an auction (the bid still rises).
 */
export function highShippingPct(price: number, shipping: number | null, auction = false): number | null {
  if (auction || shipping == null || shipping <= 0 || price <= 0) return null;
  const pct = Math.round((shipping / price) * 100);
  return pct >= 50 ? pct : null;
}
