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
