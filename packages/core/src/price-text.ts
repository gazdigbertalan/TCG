/**
 * Prices written in sale posts: "25 000 Ft", "25e Ft", "25k huf", "12,50 €", "€12.50", "$40", "£30", "1.200 Kč", "150 zł".
 * Pure; used by the "Is this a good price?" check on shared posts and screenshots.
 */
export interface TextPrice {
  value: number;
  currency: string;
  /** the text it was read from */
  raw: string;
  /** character offset in the input */
  index: number;
}

const SUFFIX: [RegExp, string][] = [
  [/^(ft|huf|forint)\b/i, 'HUF'],
  [/^(€|eur|euro|eu)\b|^€/i, 'EUR'],
  [/^(zł|zl|pln)(?![a-z])/i, 'PLN'],
  [/^(kč|kc|czk)(?![a-z])/i, 'CZK'],
  [/^(lei|ron)\b/i, 'RON'],
  [/^(kr|sek|dkk|nok)\b/i, 'SEK'],
  [/^(chf)\b/i, 'CHF'],
  [/^(gbp|£)/i, 'GBP'],
  [/^(usd|\$)/i, 'USD'],
];
const PREFIX: Record<string, string> = { '€': 'EUR', $: 'USD', '£': 'GBP' };

/** "25 000" → 25000, "12,50" → 12.5, "1.200" → 1200, "1,200.50" → 1200.5 */
function readNumber(s: string): number | null {
  const t = s.replace(/\s/g, ' ').trim();
  // thousands groups separated by space, dot or comma; optional 1–2 digit decimals
  let m = /^(\d{1,3}(?:[ .,]\d{3})+)(?:[.,](\d{1,2}))?$/.exec(t);
  if (m) return Number(m[1]!.replace(/[ .,]/g, '')) + (m[2] ? Number(`0.${m[2]}`) : 0);
  m = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(t);
  if (m) return Number(m[1]) + (m[2] ? Number(`0.${m[2]}`) : 0);
  return null;
}

const NUM = String.raw`\d{1,3}(?:[  .,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?`;

export function parsePrices(text: string): TextPrice[] {
  const out: TextPrice[] = [];
  // number [multiplier] currency: "25 000 Ft", "25e Ft", "25k huf", "25 ezer ft", "12,50€"
  const after = new RegExp(String.raw`(?<![\w/#])(${NUM})\s*(k|e|ezer|rb)?\.?\s*(ft|huf|forint|€|eur|euro|zł|zl|pln|kč|kc|czk|lei|ron|kr|sek|dkk|nok|chf|gbp|£|usd|\$)(?![a-z])`, 'gi');
  for (const m of text.matchAll(after)) {
    const n = readNumber(m[1]!);
    const cur = SUFFIX.find(([re]) => re.test(m[3]!))?.[1];
    if (n == null || !cur) continue;
    const mult = m[2] ? 1000 : 1;
    out.push({ value: n * mult, currency: cur === 'SEK' ? kronaCurrency(m[3]!) : cur, raw: m[0].trim(), index: m.index ?? 0 });
  }
  // currency sign first: "€12.50", "$40", "£ 30"
  const before = new RegExp(String.raw`([€$£])\s?(${NUM})(?![\d/])`, 'g');
  for (const m of text.matchAll(before)) {
    const n = readNumber(m[2]!);
    if (n == null || out.some((p) => Math.abs(p.index - (m.index ?? 0)) < 3)) continue;
    out.push({ value: n, currency: PREFIX[m[1]!]!, raw: m[0].trim(), index: m.index ?? 0 });
  }
  return out.filter((p) => p.value > 0).sort((a, b) => a.index - b.index);
}

const kronaCurrency = (s: string) => (/dkk/i.test(s) ? 'DKK' : /nok/i.test(s) ? 'NOK' : 'SEK');
