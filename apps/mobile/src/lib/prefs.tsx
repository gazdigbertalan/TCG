import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { store } from './storage';
import { useApi } from './api';
import { useAppAuth } from './auth';

export const CURRENCIES = ['EUR', 'HUF', 'USD', 'GBP'] as const;
export type Currency = (typeof CURRENCIES)[number];

interface Prefs { currency: Currency; setCurrency: (c: Currency) => void }
const PrefsContext = createContext<Prefs>({ currency: 'EUR', setCurrency: () => {} });
const KEY = 'pref.currency';


export function PrefsProvider({ children }: PropsWithChildren) {
  const [currency, setCurrencyState] = useState<Currency>('EUR');
  useEffect(() => {
    store.get(KEY).then((v) => { if (v && (CURRENCIES as readonly string[]).includes(v)) setCurrencyState(v as Currency); }).catch(() => {});
  }, []);
  const { enabled, isSignedIn } = useAppAuth();
  const api = useApi();
  const setCurrency = (c: Currency) => {
    setCurrencyState(c);
    store.set(KEY, c).catch(() => {});
    // keep the server in sync: push notifications and digests use the same currency
    if (enabled && isSignedIn) api('/v1/me', { method: 'PATCH', body: JSON.stringify({ displayCurrency: c }) }).catch(() => {});
  };
  return <PrefsContext.Provider value={{ currency, setCurrency }}>{children}</PrefsContext.Provider>;
}

export const usePrefs = () => useContext(PrefsContext);
