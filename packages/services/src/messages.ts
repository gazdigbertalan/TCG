/** Push notification wording per UI language (the app's own texts live in apps/mobile/src/i18n). */
export const UI_LANGUAGES = [
  'en', 'hu', 'de', 'fr', 'it', 'es', 'nl', 'pl', 'pt', 'cs', 'sk', 'ro', 'sv', 'da', 'fi', 'nb', 'el', 'hr', 'sl', 'bg', 'lt', 'lv', 'et',
] as const;
export type UiLanguage = (typeof UI_LANGUAGES)[number];

interface Words {
  targetHit: string;
  underMarket: string;
  belowAsks: string;
  inclShipping: string;
  market: string;
  medianAsk: string;
  raw: string;
  priceCut: string;
  was: string;
}

const WORDS: Record<UiLanguage, Words> = {
  en: { targetHit: 'Target hit', underMarket: 'Under market', belowAsks: 'Below asks', inclShipping: 'incl. shipping', market: 'market', medianAsk: 'median ask', raw: 'Raw', priceCut: 'Price cut', was: 'was' },
  hu: { targetHit: 'Elérte a célárat', underMarket: 'Piaci ár alatt', belowAsks: 'Az ajánlatok alatt', inclShipping: 'szállítással', market: 'piaci ár', medianAsk: 'ajánlatok mediánja', raw: 'Raw', priceCut: 'Árcsökkentés', was: 'korábban' },
  de: { targetHit: 'Zielpreis erreicht', underMarket: 'Unter Marktpreis', belowAsks: 'Unter den Angeboten', inclShipping: 'inkl. Versand', market: 'Marktpreis', medianAsk: 'Angebotsmedian', raw: 'Raw', priceCut: 'Preis gesenkt', was: 'vorher' },
  fr: { targetHit: 'Prix cible atteint', underMarket: 'Sous le marché', belowAsks: 'Sous les annonces', inclShipping: 'port compris', market: 'marché', medianAsk: 'médiane des annonces', raw: 'Raw', priceCut: 'Prix baissé', was: 'avant' },
  it: { targetHit: 'Prezzo obiettivo raggiunto', underMarket: 'Sotto mercato', belowAsks: 'Sotto le offerte', inclShipping: 'spedizione inclusa', market: 'mercato', medianAsk: 'mediana delle offerte', raw: 'Raw', priceCut: 'Prezzo ribassato', was: 'prima' },
  es: { targetHit: 'Precio objetivo alcanzado', underMarket: 'Bajo mercado', belowAsks: 'Bajo los anuncios', inclShipping: 'envío incluido', market: 'mercado', medianAsk: 'mediana de anuncios', raw: 'Raw', priceCut: 'Precio rebajado', was: 'antes' },
  nl: { targetHit: 'Richtprijs bereikt', underMarket: 'Onder de markt', belowAsks: 'Onder de vraagprijzen', inclShipping: 'incl. verzending', market: 'markt', medianAsk: 'mediane vraagprijs', raw: 'Raw', priceCut: 'Prijs verlaagd', was: 'was' },
  pl: { targetHit: 'Cena docelowa osiągnięta', underMarket: 'Poniżej rynku', belowAsks: 'Poniżej ofert', inclShipping: 'z wysyłką', market: 'rynek', medianAsk: 'mediana ofert', raw: 'Raw', priceCut: 'Obniżka ceny', was: 'wcześniej' },
  pt: { targetHit: 'Preço-alvo atingido', underMarket: 'Abaixo do mercado', belowAsks: 'Abaixo dos anúncios', inclShipping: 'portes incluídos', market: 'mercado', medianAsk: 'mediana pedida', raw: 'Raw', priceCut: 'Preço reduzido', was: 'antes' },
  cs: { targetHit: 'Cílová cena dosažena', underMarket: 'Pod trhem', belowAsks: 'Pod nabídkami', inclShipping: 'vč. poštovného', market: 'trh', medianAsk: 'medián nabídek', raw: 'Raw', priceCut: 'Sleva', was: 'dříve' },
  sk: { targetHit: 'Cieľová cena dosiahnutá', underMarket: 'Pod trhom', belowAsks: 'Pod ponukami', inclShipping: 'vrát. poštovného', market: 'trh', medianAsk: 'medián ponúk', raw: 'Raw', priceCut: 'Zľava', was: 'predtým' },
  ro: { targetHit: 'Preț țintă atins', underMarket: 'Sub piață', belowAsks: 'Sub anunțuri', inclShipping: 'cu transport', market: 'piață', medianAsk: 'mediana cerută', raw: 'Raw', priceCut: 'Preț redus', was: 'înainte' },
  sv: { targetHit: 'Målpris nått', underMarket: 'Under marknad', belowAsks: 'Under annonserna', inclShipping: 'inkl. frakt', market: 'marknad', medianAsk: 'medianpris', raw: 'Raw', priceCut: 'Sänkt pris', was: 'tidigare' },
  da: { targetHit: 'Målpris nået', underMarket: 'Under markedet', belowAsks: 'Under udbuddet', inclShipping: 'inkl. fragt', market: 'marked', medianAsk: 'median udbudspris', raw: 'Raw', priceCut: 'Nedsat pris', was: 'før' },
  fi: { targetHit: 'Tavoitehinta saavutettu', underMarket: 'Alle markkinan', belowAsks: 'Alle pyyntien', inclShipping: 'sis. postikulut', market: 'markkina', medianAsk: 'pyyntien mediaani', raw: 'Raw', priceCut: 'Hinta laski', was: 'ennen' },
  nb: { targetHit: 'Målpris nådd', underMarket: 'Under markedet', belowAsks: 'Under annonsene', inclShipping: 'inkl. frakt', market: 'marked', medianAsk: 'median prisantydning', raw: 'Raw', priceCut: 'Redusert pris', was: 'før' },
  el: { targetHit: 'Επιτεύχθηκε η τιμή-στόχος', underMarket: 'Κάτω από αγορά', belowAsks: 'Κάτω από αγγελίες', inclShipping: 'με μεταφορικά', market: 'αγορά', medianAsk: 'διάμεση ζητούμενη', raw: 'Raw', priceCut: 'Μείωση τιμής', was: 'πριν' },
  hr: { targetHit: 'Ciljna cijena dosegnuta', underMarket: 'Ispod tržišta', belowAsks: 'Ispod oglasa', inclShipping: 'uklj. dostavu', market: 'tržište', medianAsk: 'medijan oglasa', raw: 'Raw', priceCut: 'Snižena cijena', was: 'prije' },
  sl: { targetHit: 'Ciljna cena dosežena', underMarket: 'Pod trgom', belowAsks: 'Pod oglasi', inclShipping: 'z dostavo', market: 'trg', medianAsk: 'mediana oglasov', raw: 'Raw', priceCut: 'Znižana cena', was: 'prej' },
  bg: { targetHit: 'Целевата цена е достигната', underMarket: 'Под пазара', belowAsks: 'Под обявите', inclShipping: 'с доставка', market: 'пазар', medianAsk: 'медиана на обявите', raw: 'Raw', priceCut: 'Намалена цена', was: 'преди' },
  lt: { targetHit: 'Pasiekta tikslinė kaina', underMarket: 'Žemiau rinkos', belowAsks: 'Žemiau skelbimų', inclShipping: 'su pristatymu', market: 'rinka', medianAsk: 'skelbimų mediana', raw: 'Raw', priceCut: 'Kaina sumažinta', was: 'anksčiau' },
  lv: { targetHit: 'Mērķa cena sasniegta', underMarket: 'Zem tirgus', belowAsks: 'Zem sludinājumiem', inclShipping: 'ar piegādi', market: 'tirgus', medianAsk: 'sludinājumu mediāna', raw: 'Raw', priceCut: 'Cena samazināta', was: 'iepriekš' },
  et: { targetHit: 'Sihthind käes', underMarket: 'Alla turu', belowAsks: 'Alla kuulutuste', inclShipping: 'koos saatmisega', market: 'turg', medianAsk: 'kuulutuste mediaan', raw: 'Raw', priceCut: 'Hind langes', was: 'varem' },
};

export const isUiLanguage = (l: string | null | undefined): l is UiLanguage => !!l && (UI_LANGUAGES as readonly string[]).includes(l);
export const words = (lang: string | null | undefined): Words => WORDS[isUiLanguage(lang) ? lang : 'en'];
