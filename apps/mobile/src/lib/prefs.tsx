import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { Platform } from 'react-native';

export const CURRENCIES = ['EUR', 'HUF', 'USD', 'GBP'] as const;
export type Currency = (typeof CURRENCIES)[number];

interface Prefs { currency: Currency; setCurrency: (c: Currency) => void }
const PrefsContext = createContext<Prefs>({ currency: 'EUR', setCurrency: () => {} });
const KEY = 'pref.currency';

// SecureStore is native-only; on web (dev preview) fall back to localStorage
const store = {
  get: async (k: string) => (Platform.OS === 'web' ? globalThis.localStorage?.getItem(k) ?? null : SecureStore.getItemAsync(k)),
  set: async (k: string, v: string) => (Platform.OS === 'web' ? globalThis.localStorage?.setItem(k, v) : SecureStore.setItemAsync(k, v)),
};

export function PrefsProvider({ children }: PropsWithChildren) {
  const [currency, setCurrencyState] = useState<Currency>('EUR');
  useEffect(() => {
    store.get(KEY).then((v) => { if (v && (CURRENCIES as readonly string[]).includes(v)) setCurrencyState(v as Currency); }).catch(() => {});
  }, []);
  const setCurrency = (c: Currency) => { setCurrencyState(c); store.set(KEY, c).catch(() => {}); };
  return <PrefsContext.Provider value={{ currency, setCurrency }}>{children}</PrefsContext.Provider>;
}

export const usePrefs = () => useContext(PrefsContext);
