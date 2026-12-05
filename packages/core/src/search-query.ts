import { normalizeName, normalizeNumber } from './text.js';

export interface ParsedCardQuery {
  /** Name part, normalised; may be empty if the user only typed a number */
  name: string;
  /** Card number, normalised ("4/102" → "4") */
  number?: string;
  /** Printed set size ("4/102" → 102) */
  setTotal?: number;
}

/**
 * Splits free text such as "Charizard 4/102", "pikachu 025", "Umbreon VMAX TG23"
 * into name + number parts so the catalog can be searched precisely.
 */
export function parseCardQuery(input: string): ParsedCardQuery {
  let text = normalizeName(input);
  let number: string | undefined;
  let setTotal: number | undefined;

  // "4/102", "025/165", "TG23/TG30", "SV107/SV122"
  const slash = text.match(/(?:^|\s)#?([a-z]{0,4}\d{1,4}[a-z]?)\s*\/\s*([a-z]{0,4})(\d{1,4})(?=\s|$)/);
  if (slash) {
    number = normalizeNumber(slash[1]!);
    if (!slash[2]) setTotal = Number(slash[3]);
    text = text.replace(slash[0], ' ');
  } else {
    // trailing/leading standalone token with digits: "pikachu 58", "tg23 umbreon", "#25"
    const tokens = text.split(' ');
    const idx = tokens.findIndex((t) => /^#?([a-z]{0,4}\d{1,4}[a-z]?)$/.test(t) && /\d/.test(t));
    // avoid treating names like "porygon2" or "v" suffixes as numbers: only digit-containing tokens
    if (idx !== -1 && tokens.length > 1) {
      number = normalizeNumber(tokens[idx]!.replace(/^#/, ''));
      tokens.splice(idx, 1);
      text = tokens.join(' ');
    } else if (idx !== -1 && tokens.length === 1 && /^#?\d+$/.test(tokens[0]!)) {
      number = normalizeNumber(tokens[0]!.replace(/^#/, ''));
      text = '';
    }
  }

  return { name: text.replace(/\s+/g, ' ').trim(), number, setTotal };
}
