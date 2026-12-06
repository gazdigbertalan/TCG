/** Push notification wording per UI language (the app's own texts live in apps/mobile/src/i18n). */
export const UI_LANGUAGES = ['en', 'hu', 'de', 'fr', 'it', 'es', 'nl', 'pl'] as const;
export type UiLanguage = (typeof UI_LANGUAGES)[number];

interface Words {
  targetHit: string;
  underMarket: string;
  belowAsks: string;
  inclShipping: string;
  market: string;
  medianAsk: string;
  raw: string;
}

const WORDS: Record<UiLanguage, Words> = {
  en: { targetHit: 'Target hit', underMarket: 'Under market', belowAsks: 'Below asks', inclShipping: 'incl. shipping', market: 'market', medianAsk: 'median ask', raw: 'Raw' },
  hu: { targetHit: 'Elérte a célárat', underMarket: 'Piaci ár alatt', belowAsks: 'Az ajánlatok alatt', inclShipping: 'szállítással', market: 'piaci ár', medianAsk: 'ajánlatok mediánja', raw: 'Raw' },
  de: { targetHit: 'Zielpreis erreicht', underMarket: 'Unter Marktpreis', belowAsks: 'Unter den Angeboten', inclShipping: 'inkl. Versand', market: 'Marktpreis', medianAsk: 'Angebotsmedian', raw: 'Raw' },
  fr: { targetHit: 'Prix cible atteint', underMarket: 'Sous le marché', belowAsks: 'Sous les annonces', inclShipping: 'port compris', market: 'marché', medianAsk: 'médiane des annonces', raw: 'Raw' },
  it: { targetHit: 'Prezzo obiettivo raggiunto', underMarket: 'Sotto mercato', belowAsks: 'Sotto le offerte', inclShipping: 'spedizione inclusa', market: 'mercato', medianAsk: 'mediana delle offerte', raw: 'Raw' },
  es: { targetHit: 'Precio objetivo alcanzado', underMarket: 'Bajo mercado', belowAsks: 'Bajo los anuncios', inclShipping: 'envío incluido', market: 'mercado', medianAsk: 'mediana de anuncios', raw: 'Raw' },
  nl: { targetHit: 'Richtprijs bereikt', underMarket: 'Onder de markt', belowAsks: 'Onder de vraagprijzen', inclShipping: 'incl. verzending', market: 'markt', medianAsk: 'mediane vraagprijs', raw: 'Raw' },
  pl: { targetHit: 'Cena docelowa osiągnięta', underMarket: 'Poniżej rynku', belowAsks: 'Poniżej ofert', inclShipping: 'z wysyłką', market: 'rynek', medianAsk: 'mediana ofert', raw: 'Raw' },
};

export const isUiLanguage = (l: string | null | undefined): l is UiLanguage => !!l && (UI_LANGUAGES as readonly string[]).includes(l);
export const words = (lang: string | null | undefined): Words => WORDS[isUiLanguage(lang) ? lang : 'en'];
