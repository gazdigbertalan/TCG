/** Lowercase, strip accents (é → e), collapse whitespace. "Pokémon" → "pokemon". */
export function normalizeName(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Card number as printed → comparable form: "025" → "25", "TG01" → "tg1", "SWSH050" → "swsh50". */
export function normalizeNumber(n: string): string {
  const s = n.trim().toLowerCase();
  const m = s.match(/^([a-z]*)0*(\d+)([a-z]*)$/);
  if (!m) return s;
  return `${m[1]}${m[2]}${m[3]}`;
}
