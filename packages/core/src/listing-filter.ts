/**
 * Decides whether a marketplace listing is a single physical card we can price,
 * and which language it is in.
 */
export type ExclusionReason =
  | 'lot' | 'sealed' | 'fake' | 'digital' | 'accessory' | 'pick_your_card' | 'empty_slab';

const RULES: [ExclusionReason, RegExp][] = [
  ['empty_slab', /\b(EMPTY SLAB|SLAB ONLY|CASE ONLY|EMPTY CASE|LABEL ONLY)\b/],
  ['fake', /\b(PROXY|PROXIES|CUSTOM(?! GRADED)|FAN ?ART|ORICA|REPLICA|FAKE|NOT ORIGINAL|UNOFFICIAL|METAL CARD|GOLD (FOIL|PLATED|METAL) CARD|ACRYLIC)\b/],
  ['digital', /\b(CODE CARD|ONLINE CODE|PTCGO CODE|LIVE CODE|DIGITAL( CARD)?|TCG POCKET)\b/],
  ['pick_your_card', /\b(YOU PICK|PICK YOUR|CHOOSE YOUR|SELECT YOUR|U PICK|MULTI-?LISTING|COMPLETE YOUR SET)\b/],
  ['sealed', /\b(BOOSTER (PACK|BOX|BUNDLE)|SEALED (PACK|BOX)|ELITE TRAINER BOX|\bETB\b|BLISTER|COLLECTION BOX|PREMIUM COLLECTION|BUILD (&|AND) BATTLE|\bTIN\b|DISPLAY BOX)\b/],
  ['lot', /\b(LOT OF|CARD LOT|\bLOT\b|BUNDLE|BULK|\d+ ?X ?CARDS|X\d{1,3} CARDS|SET OF \d+|COMPLETE SET|MASTER SET|\d{2,} CARDS|BINDER|COLLECTION OF)\b/],
  ['accessory', /\b(SLEEVES?|TOP ?LOADERS?|PLAYMAT|DECK BOX|STORAGE BOX|DISPLAY CASE|STAND ONLY|FRAME ONLY|POSTER|STICKER|PLUSH|FIGURE)\b/],
];

export type ListingLanguage = 'en' | 'ja' | 'ko' | 'zh' | 'de' | 'fr' | 'it' | 'es' | 'pt';

const LANGS: [ListingLanguage, RegExp][] = [
  // titles on eBay DE/FR/IT/ES name the language in the site's language too
  ['ja', /\b(JAPANESE|JAPAN|JPN|JP|JAP|JAPANISCH|JAPANISCHE|JAPANISCHES|JAPONAIS|JAPONAISE|GIAPPONESE|JAPONES|JAPONESA)\b|日本/],
  ['ko', /\b(KOREAN|KOREA|KOR|KOREANISCH|COREEN|CORÉEN|COREANO)\b|한국/],
  ['zh', /\b(CHINESE|S-?CHINESE|T-?CHINESE|SIMPLIFIED CHINESE|TRADITIONAL CHINESE|CHINESISCH|CHINOIS|CINESE|CHINO)\b|中文/],
  ['de', /\b(GERMAN|DEUTSCH|DEUTSCHE|ALLEMAND|TEDESCO|ALEMAN|ALEMÁN)\b/],
  ['fr', /\b(FRENCH|FRANCAIS|FRANÇAIS|FRANCAISE|FRANZOSISCH|FRANZÖSISCH|FRANCESE|FRANCES|FRANCÉS)\b/],
  ['it', /\b(ITALIAN|ITALIANO|ITALIENISCH|ITALIEN)\b/],
  ['es', /\b(SPANISH|ESPANOL|ESPAÑOL|SPANISCH|ESPAGNOL|SPAGNOLO)\b/],
  ['pt', /\b(PORTUGUESE|PORTUGUES|PORTUGIESISCH)\b/],
];

export interface ListingClassification {
  isSingle: boolean;
  exclusion: ExclusionReason | null;
  language: ListingLanguage;
}

/** Title upper-cased with brackets and separators as spaces, padded with a space on both ends. */
export const titleForRules = (title: string) => ` ${title.toUpperCase().replace(/[|,;()[\]{}!*~]+/g, ' ').replace(/\s+/g, ' ')} `;

/** Language the title names; "English" explicitly mentioned wins over e.g. "Japanese art". Expects `titleForRules`. */
export function titleLanguage(t: string): ListingLanguage {
  return /\b(ENGLISH|ENG|ENGLISCH|ANGLAIS|INGLESE|INGLES|INGLÉS)\b/.test(t) ? 'en' : (LANGS.find(([, re]) => re.test(t))?.[0] ?? 'en');
}

export function classifyListing(title: string): ListingClassification {
  const t = titleForRules(title);
  const exclusion = RULES.find(([, re]) => re.test(t))?.[0] ?? null;
  return { isSingle: exclusion === null, exclusion, language: titleLanguage(t) };
}
