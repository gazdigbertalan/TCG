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

const WORN = /\b(LP|MP|HP|DMG|lightly played|moderately played|heavily played|played|damaged|creased?|bent|poor|excellent|good condition|EX\b(?!-?\s?MT)|VG)\b/i;
const NM = /\b(NM|near mint|mint|pack fresh|M\/NM|NM\/M)\b/i;

export function rawCondition(title: string): RawCondition {
  if (WORN.test(title)) return 'worn';
  if (NM.test(title)) return 'nm';
  return null;
}

/**
 * Printing the title names. Cardmarket prices the main printing and the reverse holo; special printings
 * (Poké Ball / Master Ball patterns, stamped, staff, prerelease, cosmos holo …) are separate products
 * priced far apart, so a listing of one must not be rated against the plain card.
 */
export type TitlePrinting = 'reverse' | 'special' | null;

const SPECIAL_PRINTING = /\b(master ?ball|pok[eé] ?ball|love ?ball|quick ?ball|dusk ?ball|friend ?ball|energy symbol pattern|stamp(?:ed)?|staff|pre-?release|cosmos|cracked ice|league|championship|world ?championships?|jumbo|oversized?|error|misprint|mis-?cut|1st ed(?:ition)?|first edition|shadowless)\b/i;
const REVERSE_PRINTING = /\b(rev(?:erse)?[ -]?holo(?:foil)?|reverse(?: foil)?|rh)\b/i;

export function titlePrinting(title: string, cardName?: string): TitlePrinting {
  // the trainer cards "Poké Ball", "Master Ball" … are not a printing
  const t = cardName ? title.toLowerCase().split(cardName.toLowerCase()).join(' ') : title;
  if (SPECIAL_PRINTING.test(t)) return 'special';
  if (REVERSE_PRINTING.test(t)) return 'reverse';
  return null;
}

/** Below this a raw card's price is mostly postage and handling: percentages against the market say nothing. */
export const MIN_RAW_REFERENCE_EUR = 2;
