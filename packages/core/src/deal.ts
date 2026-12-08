export type DealLabel = 'underpriced' | 'fair' | 'overpriced';

export interface DealThresholds {
  /** at or below this difference the listing is underpriced, e.g. -0.15 = 15 % under market */
  under: number;
  over: number;
}

export const DEFAULT_DEAL: DealThresholds = { under: -0.15, over: 0.15 };

/** Compare a price with a market reference (same currency). diffPct: -23 = 23 % under market. */
export function rateDeal(price: number, reference: number, t: DealThresholds = DEFAULT_DEAL): { diffPct: number; label: DealLabel } | null {
  if (!(reference > 0) || !(price > 0)) return null;
  const diff = price / reference - 1;
  return {
    diffPct: Math.round(diff * 100),
    label: diff <= t.under ? 'underpriced' : diff >= t.over ? 'overpriced' : 'fair',
  };
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/**
 * Condition of an ungraded card as the title states it. Market references (Cardmarket trend)
 * describe Near Mint copies, so worn copies must not be rated against them.
 */
export type RawCondition = 'nm' | 'worn' | null;

const WORN = /\b(LP|MP|HP|DMG|lightly played|moderately played|heavily played|played|damaged|besch(ä|ae)digt|bespielt|abîmée?|ab[iî]m[ée]e?|danneggiat[ao]|da[ñn]ad[ao]|s[ée]r[üu]lt|creased?|bent|poor|excellent|good condition|EX\b(?!-?\s?MT)|VG)\b/i;
const NM = /\b(NM|near mint|mint|pack fresh|M\/NM|NM\/M)\b/i;

export function rawCondition(title: string): RawCondition {
  if (WORN.test(title)) return 'worn';
  if (NM.test(title)) return 'nm';
  return null;
}

/**
 * Printing the title names. Cardmarket prices the main printing and the reverse holo; special printings
 * (Poké Ball / Master Ball patterns, stamped, staff, prerelease, cosmos holo, 1st Edition, Shadowless …) sell
 * far apart from the plain card, so listings are grouped by printing and only compared within their group.
 */
export type TitlePrinting = 'reverse' | 'special' | null;

// [group, pattern]; the first that matches names the group
const PRINTINGS: [string, RegExp][] = [
  ['1st-edition', /\b(1st ed(?:ition)?|1st(?! (?:place|prize|anniversary|gen))|first edition|1\. ?(?:edition|auflage)|erstauflage|1(?:ere|ère) [eé]dition|premi[eè]re [eé]dition|prima edizione)\b/],
  // Base Set Pikachu's red cheeks (1st Edition, Shadowless, E3) sell far above the yellow ones
  ['red-cheeks', /\bred cheeks?\b/],
  // Legendary Collection's theme-deck reprints (Charizard 3/110 of the Lava deck) are not holo and sell for a quarter
  ['non-holo', /\blegendary collection\b.*\b(non[- ]?holo|deck exclusives?|lava|theme deck|regular)\b|\b(non[- ]?holo|deck exclusives?|lava (theme )?deck)\b.*\blegendary collection\b/],
  ['shadowless', /\bshadowless\b/],
  // Base Set's 1999-2000 "4th print" (UK) sells apart from the unlimited print
  ['4th-print', /\b(4th print(?:ing)?|1999-2000|uk print)\b/],
  ['master-ball', /\bmaster ?ball\b/],
  ['poke-ball', /\bpok[eé] ?ball\b/],
  ['love-ball', /\blove ?ball\b/], ['quick-ball', /\bquick ?ball\b/], ['dusk-ball', /\bdusk ?ball\b/], ['friend-ball', /\bfriend ?ball\b/],
  ['energy-pattern', /\benergy symbol pattern\b/],
  ['staff', /\bstaff\b/],
  ['prerelease', /\bpre-?release\b/],
  // promos of the same card with a stamp: holiday calendar (snowflake), Pokémon Together, Poké Post, Pokémon Day, Battle Academy
  // the Holiday Calendar's snowflake stamp sells far below other stamps (Pikachu 025/165: ~€15 vs ~€130 Pokémon Together)
  ['holiday', /\b(holiday calend[ae]r|advent calendar|snowflake)\b/],
  ['stamped', /\b(stamp(?:ed)?|league|championships?|pok[eé]mon together|pok[eé] post|pok[eé]mon day|battle academy|surprise box|e3)\b/],
  ['cosmos', /\b(cosmos|kosmos|costco|mini tins?)\b/],
  ['cracked-ice', /\bcracked ice\b/],
  ['jumbo', /\b(jumbo|oversized?|box ?topper)\b/],
  ['error', /\b(error|misprint|mis-?cut|additional ink|insufficient ink|holo bleed|crimp)\b/],
  ['reverse', /\b(rev(?:erse)?[ -]?holo(?:foil)?|reverse(?: foil)?|rh)\b/],
];

/** Printing group of a listing: '' for the plain card, else e.g. '1st-edition', 'master-ball', 'reverse'. */
export function printingGroup(title: string, cardName?: string): string {
  // the trainer cards "Poké Ball", "Master Ball" … are not a printing
  let t = title.toLowerCase();
  if (cardName) t = t.split(cardName.toLowerCase()).join(' ');
  // "No Shadowless Goldstar", "NO ERROR": keyword stuffing names what the card is not
  t = t.replace(/\b(?:no|not|kein|nicht)\s+(?!\d)[a-z0-9.]+/g, ' ');
  // of Legendary Collection's cards only Charizard is a holo rare that also came non-holo (Lava deck)
  const g = PRINTINGS.find(([name, re]) => re.test(t) && (name !== 'non-holo' || /^charizard$/i.test(cardName ?? '')))?.[0] ?? '';
  // an error copy of a special printing ("Shadowless … ink error") sells as both
  return g && g !== 'error' && g !== 'reverse' && ERROR.test(t) ? `${g} · error` : g;
}
const ERROR = PRINTINGS.find(([g]) => g === 'error')![1];

/**
 * Slab labels that sell apart from the plain grade: BGS Black Label 10, CGC / BGS Pristine 10, and PSA's
 * qualifiers (OC off-center, MC miscut, ST stain, PD print defect, OF out of focus, MK marks), which sell lower.
 */
export function slabGroup(title: string): string {
  const t = title.toUpperCase();
  if (/\bBLACK ?LABEL\b/.test(t)) return 'black-label';
  if (/\bPRISTINE\b/.test(t)) return 'pristine';
  if (/\bPSA[ :#-]*(?:GEM ?(?:MINT|MT)|MINT|NM-MT|NM|EX-MT|VG-EX)?[ :#-]*\d{1,2}(?:\.5)?[ (]*(OC|MC|ST|PD|OF|MK)\b/.test(t)) return 'qualified';
  return '';
}

export function titlePrinting(title: string, cardName?: string): TitlePrinting {
  const g = printingGroup(title, cardName);
  return g === '' ? null : g === 'reverse' ? 'reverse' : 'special';
}

/** Below this a raw card's price is mostly postage and handling: percentages against the market say nothing. */
export const MIN_RAW_REFERENCE_EUR = 2;
