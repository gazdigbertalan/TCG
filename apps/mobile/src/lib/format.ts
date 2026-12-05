import { useEffect, useState } from 'react';

export function formatMoney(value: number, currency: string, locale?: string) {
  const digits = currency === 'HUF' ? 0 : 2;
  // "408 241 Ft" reads naturally for forints; other currencies keep the symbol style
  locale ??= currency === 'HUF' ? 'hu-HU' : 'en-GB';
  return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** "just now", "12m", "3h", "2d" */
export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export const gradeLabel = (key: string) => (key === 'raw' ? 'Raw' : key === 'unknown' ? 'Graded' : key.replace(':', ' '));
