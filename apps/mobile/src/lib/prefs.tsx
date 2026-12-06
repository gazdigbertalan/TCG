import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { deviceLocale, LANGUAGES, useI18n } from '../i18n';
import { store } from './storage';

/** Same list as DISPLAY_CURRENCIES in @tcg/core (the API rejects anything else). */
export const CURRENCIES = ['EUR', 'HUF', 'PLN', 'CZK', 'RON', 'SEK', 'DKK', 'NOK', 'CHF', 'GBP', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];

const COUNTRY_CURRENCY: Record<string, Currency> = {
  HU: 'HUF', PL: 'PLN', CZ: 'CZK', RO: 'RON', SE: 'SEK', DK: 'DKK', NO: 'NOK', CH: 'CHF', LI: 'CHF', GB: 'GBP', US: 'USD',
};
/** Countries the landed-cost estimate knows (EU VAT rates); same as EU_COUNTRIES in @tcg/core. */
const EU = new Set(['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE']);

/** 'hu-HU' → 'HU'; null when the locale names no region. */
const regionOf = (locale: string) => {
  const r = locale.split(/[-_]/).find((p, i) => i > 0 && /^[A-Za-z]{2}$/.test(p));
  return r ? r.toUpperCase() : null;
};

interface Prefs {
  /** The currency prices are shown in: the user's own choice, else their country's currency */
  currency: Currency;
  setCurrency: (c: Currency) => void;
  /** Delivery country for landed cost (EU), from the phone's region or the chosen language */
  country: string;
}
const PrefsContext = createContext<Prefs>({ currency: 'EUR', setCurrency: () => {}, country: 'HU' });
const KEY = 'pref.currency';

export function PrefsProvider({ children }: PropsWithChildren) {
  const [chosen, setChosen] = useState<Currency | null>(null);
  useEffect(() => {
    store.get(KEY).then((v) => { if (v && (CURRENCIES as readonly string[]).includes(v)) setChosen(v as Currency); }).catch(() => {});
  }, []);
  const { choice } = useI18n();

  // Where the user is: a language picked in Profile wins (Magyar → Hungary), else the phone's region.
  const region = useMemo(() => {
    const picked = choice && choice !== 'en' ? LANGUAGES.find((l) => l.code === choice)?.locale : null;
    return regionOf(picked ?? deviceLocale());
  }, [choice]);
  const currency: Currency = chosen ?? (region ? COUNTRY_CURRENCY[region] : undefined) ?? 'EUR';
  const country = region && EU.has(region) ? region : 'HU';

  const setCurrency = (c: Currency) => {
    setChosen(c);
    store.set(KEY, c).catch(() => {});
  };
  return <PrefsContext.Provider value={{ currency, setCurrency, country }}>{children}</PrefsContext.Provider>;
}

export const usePrefs = () => useContext(PrefsContext);
