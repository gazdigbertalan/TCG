import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { I18nManager, NativeModules, Platform } from 'react-native';
import { store } from '../lib/storage';
import { de } from './de';
import { en, type Dict, type Plural, type Translation } from './en';
import { es } from './es';
import { fr } from './fr';
import { hu } from './hu';
import { it } from './it';
import { nl } from './nl';
import { pl } from './pl';
import { pt } from './pt';
import { cs } from './cs';
import { sk } from './sk';
import { ro } from './ro';
import { sv } from './sv';
import { da } from './da';
import { fi } from './fi';
import { nb } from './nb';
import { el } from './el';
import { hr } from './hr';
import { sl } from './sl';
import { bg } from './bg';
import { lt } from './lt';
import { lv } from './lv';
import { et } from './et';

/** UI languages, named in their own language. English is the default and the fallback for missing keys. */
export const LANGUAGES = [
  { code: 'en', name: 'English', locale: 'en-GB' },
  { code: 'hu', name: 'Magyar', locale: 'hu-HU' },
  { code: 'de', name: 'Deutsch', locale: 'de-DE' },
  { code: 'fr', name: 'Français', locale: 'fr-FR' },
  { code: 'it', name: 'Italiano', locale: 'it-IT' },
  { code: 'es', name: 'Español', locale: 'es-ES' },
  { code: 'nl', name: 'Nederlands', locale: 'nl-NL' },
  { code: 'pl', name: 'Polski', locale: 'pl-PL' },
  { code: 'pt', name: 'Português', locale: 'pt-PT' },
  { code: 'cs', name: 'Čeština', locale: 'cs-CZ' },
  { code: 'sk', name: 'Slovenčina', locale: 'sk-SK' },
  { code: 'ro', name: 'Română', locale: 'ro-RO' },
  { code: 'sv', name: 'Svenska', locale: 'sv-SE' },
  { code: 'da', name: 'Dansk', locale: 'da-DK' },
  { code: 'fi', name: 'Suomi', locale: 'fi-FI' },
  { code: 'nb', name: 'Norsk', locale: 'nb-NO' },
  { code: 'el', name: 'Ελληνικά', locale: 'el-GR' },
  { code: 'hr', name: 'Hrvatski', locale: 'hr-HR' },
  { code: 'sl', name: 'Slovenščina', locale: 'sl-SI' },
  { code: 'bg', name: 'Български', locale: 'bg-BG' },
  { code: 'lt', name: 'Lietuvių', locale: 'lt-LT' },
  { code: 'lv', name: 'Latviešu', locale: 'lv-LV' },
  { code: 'et', name: 'Eesti', locale: 'et-EE' },
] as const;
export type Lang = (typeof LANGUAGES)[number]['code'];

const DICTS: Record<Lang, Translation> = { en, hu, de, fr, it, es, nl, pl, pt, cs, sk, ro, sv, da, fi, nb, el, hr, sl, bg, lt, lv, et };

type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string | Plural ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>
}[keyof T & string];
/** Every translatable key, e.g. 'card.lowestNow' */
export type TKey = Leaves<Dict>;
export type Params = Record<string, string | number>;

/** The phone's language setting, e.g. 'hu-HU', read without extra native modules. */
export function deviceLocale(): string {
  try {
    if (Platform.OS === 'android') {
      const id = (I18nManager as unknown as { getConstants?: () => { localeIdentifier?: string } }).getConstants?.().localeIdentifier;
      if (id) return id.replace('_', '-');
    }
    if (Platform.OS === 'ios') {
      const s = NativeModules.SettingsManager?.settings as { AppleLanguages?: string[]; AppleLocale?: string } | undefined;
      const id = s?.AppleLanguages?.[0] ?? s?.AppleLocale;
      if (id) return id.replace('_', '-');
    }
    if (Platform.OS === 'web' && globalThis.navigator?.language) return globalThis.navigator.language;
    return Intl.DateTimeFormat().resolvedOptions().locale || 'en';
  } catch {
    return 'en';
  }
}

/** Best supported UI language for a locale; anything unsupported → English. */
export function pickLang(locale: string): Lang {
  let code = locale.toLowerCase().split(/[-_]/)[0];
  // Norwegian phones report nb, no or nn
  if (code === 'no' || code === 'nn') code = 'nb';
  return (LANGUAGES.find((l) => l.code === code)?.code ?? 'en') as Lang;
}

/** Locale for numbers and dates: the phone's own (regional formats) when it speaks the UI language. */
export function formatLocale(lang: Lang, device = deviceLocale()): string {
  return pickLang(device) === lang && device.includes('-') ? device : LANGUAGES.find((l) => l.code === lang)!.locale;
}

const lookup = (d: Translation, key: string): string | Plural | undefined => {
  let cur: unknown = d;
  for (const part of key.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return typeof cur === 'string' || (cur && typeof cur === 'object' && 'other' in cur) ? (cur as string | Plural) : undefined;
};

function pluralCategory(lang: Lang, n: number): keyof Plural {
  try {
    return new Intl.PluralRules(lang).select(n) as keyof Plural;
  } catch {
    // engines without Intl.PluralRules: CLDR rules for whole numbers
    const m10 = n % 10, m100 = n % 100;
    switch (lang) {
      case 'pl':
        if (n === 1) return 'one';
        return m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'few' : 'many';
      case 'cs': case 'sk':
        return n === 1 ? 'one' : n >= 2 && n <= 4 ? 'few' : 'other';
      case 'hr':
        if (m10 === 1 && m100 !== 11) return 'one';
        return m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'few' : 'other';
      case 'sl':
        return m100 === 1 ? 'one' : m100 === 2 ? 'two' : m100 === 3 || m100 === 4 ? 'few' : 'other';
      case 'lt':
        if (m10 === 1 && (m100 < 11 || m100 > 19)) return 'one';
        return m10 >= 2 && (m100 < 11 || m100 > 19) ? 'few' : 'other';
      case 'lv':
        if (m10 === 0 || (m100 >= 11 && m100 <= 19)) return 'zero';
        return m10 === 1 && m100 !== 11 ? 'one' : 'other';
      case 'ro':
        return n === 1 ? 'one' : n === 0 || (m100 >= 2 && m100 <= 19) ? 'few' : 'other';
      case 'fr': case 'pt':
        return n === 0 || n === 1 ? 'one' : 'other';
      default:
        return n === 1 ? 'one' : 'other';
    }
  }
}

/** Translate a key for a language, falling back to English; `{x}` is replaced from params, `count` picks a plural. */
export function translate(lang: Lang, key: TKey, params?: Params): string {
  const v = lookup(DICTS[lang], key) ?? lookup(en, key) ?? key;
  let s: string;
  if (typeof v === 'string') s = v;
  else {
    const n = Number(params?.count ?? 0);
    s = v[pluralCategory(lang, n)] ?? v.other;
  }
  return params ? s.replace(/\{(\w+)\}/g, (m, k: string) => (params[k] != null ? String(params[k]) : m)) : s;
}

// Read by formatMoney / timeAgo, which are called outside React components too.
let currentLang: Lang = pickLang(deviceLocale());
let currentLocale = formatLocale(currentLang);
export const getLang = () => currentLang;
export const getFormatLocale = () => currentLocale;
export const tr = (key: TKey, params?: Params) => translate(currentLang, key, params);

interface I18n {
  lang: Lang;
  /** null = follow the phone's language */
  choice: Lang | null;
  setChoice: (l: Lang | null) => void;
  t: (key: TKey, params?: Params) => string;
}
const I18nContext = createContext<I18n>({ lang: currentLang, choice: null, setChoice: () => {}, t: tr });
const KEY = 'pref.language';

export function I18nProvider({ children }: PropsWithChildren) {
  const [choice, setChoiceState] = useState<Lang | null>(null);
  useEffect(() => {
    store.get(KEY).then((v) => { if (v && v in DICTS) setChoiceState(v as Lang); }).catch(() => {});
  }, []);
  const lang = choice ?? pickLang(deviceLocale());
  currentLang = lang;
  currentLocale = formatLocale(lang);

  const setChoice = useCallback((l: Lang | null) => {
    setChoiceState(l);
    store.set(KEY, l ?? '').catch(() => {});
  }, []);
  const t = useCallback((key: TKey, params?: Params) => translate(lang, key, params), [lang]);
  const value = useMemo(() => ({ lang, choice, setChoice, t }), [lang, choice, setChoice, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
export const useT = () => useContext(I18nContext).t;
