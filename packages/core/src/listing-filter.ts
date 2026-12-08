/**
 * Decides whether a marketplace listing is a single physical card we can price,
 * and which language it is in.
 */
export type ExclusionReason =
  | 'lot' | 'sealed' | 'fake' | 'digital' | 'accessory' | 'pick_your_card' | 'empty_slab';

const RULES: [ExclusionReason, RegExp][] = [
  ['empty_slab', /\b(EMPTY SLAB|SLAB ONLY|CASE ONLY|EMPTY CASE|LABEL ONLY)\b/],
  ['fake', /\b(PROXY|PROXIES|CUSTOM(?! GRADED)|FAN ?ART|ORICA|REPLICA|FAKE|NOT ORIGINAL|UNOFFICIAL|METALL?(?! (ENERGY|GOGGLES|SAUCER|COAT|CORE|BARRIER|LINK|SHIELD|GEAR|CHAIN|BRIDGE))|GOLD (FOIL|PLATED|METAL)( CARD)?|SOLID METAL\w*|ACRYLIC|METALLKARTE|NON[- ]?TCG|REPRO(DU[CK]TION|DUKTION|DUCTIONS?)?|PERU(VIAN)?|PERUANISCH\w*|METALLFOLIE|VON EINEM FAN|FAN ?MADE|WOOD(EN)?( CARD)?|HOLZ|3D|NOVELTY|NEUHEIT|DOUJIN|COSPLAY|HOMAGE|HAND[- ]?PAINTED|BY A FAN|FUN ART|MÉTAL|ACRYL CHARM|LAMIN(ATED)?|RAINBOW GOLD|TEXTURED GOLD|GOLD FULL ART FOIL|(GREEN|ORANGE|BLACK|SILVER|RAINBOW|PURPLE|PINK) (METAL )?FOIL)\b/],
  ['digital', /\b(CODE CARD|ONLINE CODE|PTCGO CODE|LIVE CODE|DIGITAL( CARD)?|TCG POCKET)\b/],
  ['pick_your_card', /\b(YOU PICK|PICK YOUR|CHOOSE YOUR|SELECT YOUR|U PICK|MULTI-?LISTING|COMPLETE YOUR SET|YOU CHOOSE|CHOOSE A CARD|WÄHLEN SIE|WÄHLE DEINE|AUSSUCHEN|AUSWÄHLEN|AUSWAHL|EINZELKARTEN|SIE WÄHLEN|SET CARDS)\b/],
  ['sealed', /\b(BOOSTER (PACK|BOX|BUNDLE)|SEALED (PACK|BOX)|ELITE TRAINER BOX|\bETB\b|BLISTER(?! ?EXCLUSIVES?)|COLLECTION BOX|PREMIUM COLLECTION|BUILD (&|AND) BATTLE|\bTIN\b|DISPLAY BOX)\b/],
  ['lot', /\b(LOT OF|CARD LOT|\bLOT\b|BUNDLE|BULK|\d+ ?X ?CARDS|([2-9]|\d{2,}) ?X CARD|[1-9]\d{1,2} ?X(?!\/)|SEQ|X\d{1,3} CARDS|SET OF \d+|COMPLETE SET|MASTER SET|\d{2,} CARDS|BINDER|COLLECTION OF|MYSTERY ?(PACK|BOX)\w*|BOTH CARDS|SEQUENTIAL\w*|\w*LOTTO|RAFFLE|GIVEAWAY|1-100)\b|^ ([2-9]|\d{2,}) ?X /],
  ['accessory', /\b(SLEEVES?|TOP ?LOADERS?|PLAYMAT|DECK BOX|STORAGE BOX|DISPLAY CASE|STAND ONLY|FRAME ONLY|POSTER|STICKER|AUFKLEBER|PLUSH|PLÜSCH\w*|BLANKET|DECKE|FIGURE|KEYCHAIN|KEY ?RING|SCHLÜSSELANHÄNGER|CARD SKIN|SKIN|KREDITKARTEN\w*|MAGNET|KÜHLSCHRANKMAGNET|PINS?|COIN|\w*MÜNZE|MAGNETRAHMEN|PACK ART|OHNE KARTEN?|WITHOUT CARDS?|LANYARD|NO CARD(?! ?(NUMBER|#))|CARD NOT INCLUDED|KARTE NICHT ENTHALTEN|ART INSERT|DISPLAY MOUNT|PRINT A4|FRAMED|\w*VITRINE|SHOWCASE|BLECHSCHILD|MAGNETIC DISPLAY)\b/],
];

export type ListingLanguage = 'en' | 'ja' | 'ko' | 'zh' | 'de' | 'fr' | 'it' | 'es' | 'pt' | 'nl';

const LANGS: [ListingLanguage, RegExp][] = [
  // titles on eBay DE/FR/IT/ES name the language in the site's language too
  // "SV2a", "S12a", "M2a": Japanese set codes; "Monster Ball" / "Master Ball Mirror": Japanese names of the ball patterns
  ['ja', /\b(JAPANESE|JAPAN|JPN|JP|JAP|JAPANISCH|JAPANISCHE|JAPANISCHES|JAPON|JAPONAIS|JAPONAISE|GIAPPONESE|JAPONES|JAPONÉS|JAPONESA|(SV|SM|S|M)\d{1,2}A|MONSTER ?BALL|BALL MIRROR)\b|\b(SV|SM|S|M)\d{1,2}AJAPAN|日本|🇯🇵/],
  ['ko', /\b(KOREAN|KOREA|KOR|KOREANISCH|COREEN|CORÉEN|COREANO)\b|[\uAC00-\uD7AF]|🇰🇷/],
  ['zh', /\b(CHINESE|S-?CHINESE|T-?CHINESE|SIMPLIFIED CHINESE|TRADITIONAL CHINESE|CHINESISCH|CHINOIS|CINESE|CHINO)\b|中文/],
  ['de', /\b(GERMAN|DEUTSCH|DEUTSCHE|ALLEMAND|TEDESCO|ALEMAN|ALEMÁN)\b|🇩🇪/],
  ['fr', /\b(FRENCH|FRANCAIS|FRANÇAIS|FRANCAISE|FRANZOSISCH|FRANZÖSISCH|FRANCESE|FRANCES|FRANCÉS)\b|🇫🇷/],
  ['it', /\b(ITALIAN|ITALIANO|ITALIENISCH|ITALIENISCHE|ITALIEN|ITALIANA|ITA)\b|🇮🇹/],
  ['es', /\b(SPANISH|ESPANOL|ESPAÑOL|SPANISCH|ESPAGNOL|SPAGNOLO|SPAIN|ESPAÑA|ESPANA|ESP|GRAN FIESTA)\b|🇪🇸/],
  ['nl', /\b(DUTCH|NEDERLANDS|NIEDERLÄNDISCH|NIEDERLANDISCH|HOLLÄNDISCH)\b|🇳🇱/],
  ['pt', /\b(PORTUGUESE|PORTUGUES|PORTUGIESISCH)\b/],
];

export interface ListingClassification {
  isSingle: boolean;
  exclusion: ExclusionReason | null;
  language: ListingLanguage;
}

/** Title upper-cased with brackets and separators as spaces, padded with a space on both ends. */
export const titleForRules = (title: string) => ` ${title.toUpperCase().replace(/[|,;()[\]{}!*~]+/g, ' ').replace(/\s+/g, ' ')} `;

/**
 * Short language codes sellers append ("Lugia 9/111 ITA", "Mew DE", "Pokémon Karte Fr") and the local names of sets
 * (an Italian "Silver Storm", a German "Fatal Flames"). Read on the title as written: an upper-case "IT" in an
 * all-caps English title ("GET IT NOW") is not Italian.
 */
const CODES: [ListingLanguage, RegExp, RegExp][] = [
  // [language, code as written (case matters), local set or Pokémon names (any case)]
  ['it', /\b(IT|ITA|Ita|ita)\b/, /\b(silver storm|ethereal evolutions?|evoluzioni|heroic (ascent|ascension|rise)|ascesa eroica|phantom flames?|spectral flames?|ghost flames?|spirit flames?|tempesta argentata)\b|ätherische evolution/i],
  ['de', /\b(DE|DEU|GER)\b/, /\b(silberne sturmwinde|silver stormwind|erhabene helden|sublime heroes|noble heroes|fatal flames|heroischer aufstieg|glurak|bisaflor|turtok|dragoran|nachtara)\b/i],
  ['fr', /\b(FR|Fr|FRA|EV0?\d(?:\.\d)?)\b/, /\b(celestial evolution|scarlet (and|&) purple|[eé]carlate|dracaufeu|tortank|florizarre|noctali|dracolosse|ectoplasma|[eé]voli)\b/i],
  ['nl', /\b(NL|NED)\b/, /$^/],
  ['pt', /\b(PT|BR|POR)\b/, /$^/],
];

/** Language the title names; "English" explicitly mentioned wins over e.g. "Japanese art". Expects `titleForRules`; `original` is the title as written. */
export function titleLanguage(t: string, original?: string): ListingLanguage {
  if (/\b(ENGLISH|ENG|EN|ENGLISCH|ANGLAIS|INGLESE|INGLES|INGLÉS)\b|🇬🇧|🇺🇸/.test(t)) return 'en';
  const named = LANGS.find(([, re]) => re.test(t))?.[0];
  if (named || !original) return named ?? 'en';
  // the Poké Ball / Master Ball patterns of 151 exist only in the Japanese set
  if (/\b151\b/.test(t) && /\b(MASTER ?BALL|POK[EÉ] ?BALL)\b/.test(t)) return 'ja';
  const caps = (original.match(/[a-z]/g)?.length ?? 0) < (original.match(/[A-Z]/g)?.length ?? 0);
  // an all-caps title ending in a language code: "… 151 NEW FR"
  const tail = original.trim().replace(/(?: (?:new|neuf|neu|nuovo|nm|mint|near mint|lp))+$/i, '').match(/\b(FR|DE|IT|ITA|ES|NL|PT)$/);
  if (tail) return ({ FR: 'fr', DE: 'de', IT: 'it', ITA: 'it', ES: 'es', NL: 'nl', PT: 'pt' } as const)[tail[1] as 'FR'];
  for (const [lang, code, names] of CODES) {
    const m = original.match(code);
    if ((m && !(caps && /^[A-Z]{2}$/.test(m[0]))) || names.test(original)) return lang;
  }
  return 'en';
}

/** Distinct card numbers ("4/102") in a title: two or more is several cards. */
function cardNumberCount(title: string): number {
  const seen = new Set<string>();
  for (const m of title.matchAll(/(?:^|[^A-Za-z0-9/])([A-Za-z]{0,3})0*(\d{1,3})\s*\/\s*[A-Za-z]{0,3}0*(\d{2,3})(?![0-9/])/g)) {
    if (Number(m[3]) >= 15) seen.add(`${m[1]!.toLowerCase()}${m[2]}/${m[3]}`);
  }
  return seen.size;
}

/** A card printed in gold and sold raw is a fan-made gold card; graded gold cards are the real hyper rares. */
const RAW_GOLD = /\bGOLD (POK[EÉ]MON )?(CARD|KARTE)\b|\bGOLD(KARTE|CARD)\b/;
const GRADED = /\b(PSA|BGS|CGC|SGC|TAG|ACE|BECKETT|GRADED)\b/;

export function classifyListing(title: string): ListingClassification {
  const t = titleForRules(title);
  let exclusion = RULES.find(([, re]) => re.test(t))?.[0] ?? null;
  // "Extended Art case for PSA …" is a display case; "PSA 10 w/ extended art case" is the card with a case
  if (!exclusion && /\b(EXTEN?D?ED ART(WORK)?|ART CASE|ACRYL(IC)? CASE|MAGNETIC CASE)\b/.test(t) && !/\b(W\/|WITH|INCL\w*)/.test(t)) exclusion = 'accessory';
  if (!exclusion && RAW_GOLD.test(t) && !GRADED.test(t)) exclusion = 'fake';
  if (!exclusion && cardNumberCount(title) >= 2) exclusion = 'lot';
  // "Lugia Legend Top + Bottom 113+114/123": two cards on one number
  if (!exclusion && /\b\d{1,3} ?\+ ?\d{1,3} ?\/ ?\d/.test(t)) exclusion = 'lot';
  // "1st ed unli /111 LUGIA FERALIGATOR …": a set's cards offered without a number of their own
  if (!exclusion && /[A-Z] \/\d{2,3}(?![\d/])/.test(t)) exclusion = 'pick_your_card';
  // "#290 … SIR & #271 … MAR": two cards
  if (!exclusion && new Set([...t.matchAll(/#\s?0*(\d{1,3})\b/g)].map((m) => m[1])).size >= 2 && /&| AND | \+ /.test(t)) exclusion = 'lot';
  return { isSingle: exclusion === null, exclusion, language: titleLanguage(t, title) };
}
