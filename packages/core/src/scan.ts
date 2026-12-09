import { normalizeName, normalizeNumber } from './text.js';

/** What a photo of a card says, read from on-device OCR lines (top to bottom). */
export interface ScanText {
  /** collector number, normalised: "063/198" → "63", "TG23/TG30" → "tg23" */
  number?: string;
  /** printed set size: "063/198" → 198 (absent for "TG23/TG30") */
  setTotal?: number;
  /** set code printed next to the number on modern cards: "SVI", "PAL", "MEW" */
  setCode?: string;
  /** lines that may be the card name, best first, normalised */
  names: string[];
  /** illustrator from "Illus. takuyoo" at the bottom: tells printings of the same name apart */
  illustrator?: string;
}

// words on a card that are never its name
const NOT_NAME = new Set([
  'basic', 'stage', 'stage 1', 'stage 2', 'pokemon', 'trainer', 'item', 'supporter', 'stadium', 'energy', 'tool', 'pokemon tool',
  'weakness', 'resistance', 'retreat', 'retreat cost', 'ability', 'poke-power', 'poke-body', 'evolves from', 'put',
  'basic pokemon', 'special energy', 'basic energy', 'trainer item', 'trainer supporter', 'tera', 'ancient', 'future', 'mega evolution',
  'nintendo', 'creatures', 'game freak', 'illus', 'length', 'weight', 'no',
]);
const RULE_WORDS = /\b(your|opponent|damage|attack|discard|draw|deck|hand|bench|active|turn|flip|coin|search|shuffle|energy card|this pokemon|each|card|prize|heads|tails|you may)\b/;

// OCR mixes up these letters and digits inside numbers
const DIGIT_FIX: Record<string, string> = { o: '0', q: '0', d: '0', i: '1', l: '1', '|': '1', s: '5', b: '8', z: '2', g: '6' };
const fixDigits = (s: string) => s.replace(/[oqdil|sbzg]/g, (c) => DIGIT_FIX[c] ?? c);

/**
 * Parse the OCR lines of a card photo. Robust to the usual OCR noise: "O63/198" → 63/198,
 * HP and attack lines are not names, the set code before the number is picked up ("SVI EN 063/198").
 */
export function parseScanText(lines: string[]): ScanText {
  const out: ScanText = { names: [] };
  const clean = lines.flatMap((l) => l.split(/\n/)).map((l) => normalizeName(l)).filter(Boolean);

  // collector number: last match wins (it sits at the bottom of the card)
  for (const l of clean) {
    // "063/198", "tg23/tg30", "sv049/sv094", "4/102", "o63 / 198"
    const re = /(?:^|[^a-z0-9])([a-z]{0,4}[0-9oqdil|sbzg]{1,4})\s*\/\s*([a-z]{0,4})([0-9oqdil|sbzg]{2,4})(?![a-z0-9])/g;
    for (const m of l.matchAll(re)) {
      // a letter prefix on the number only exists when the total has one too ("TG23/TG30");
      // otherwise letters are misread digits ("O63/198")
      const prefix = m[2] ? m[1]!.match(/^[a-z]*/)![0] : '';
      const digits = fixDigits(m[1]!.slice(prefix.length));
      const total = fixDigits(m[3]!);
      if (!/^\d+$/.test(digits) || !/^\d+$/.test(total)) continue;
      out.number = normalizeNumber(`${prefix}${digits}`);
      out.setTotal = m[2] ? undefined : Number(total);
      // "svi en 063/198", "g pal en 012/193": the set code is the 2–4 letter word before the language
      const before = l.slice(0, m.index).trim().split(/\s+/);
      const code = before.filter((w) => /^[a-z]{2,4}$/.test(w) && !['en', 'de', 'fr', 'it', 'es', 'pt'].includes(w)).at(-1);
      out.setCode = code ? code.toUpperCase() : undefined;
    }
  }

  // "Illus. takuyoo": the artist, a strong clue when the number is too small to read
  for (const l of clean) {
    const m = l.match(/^illus(?:trator)?\.?\s*([a-z][a-z0-9 .'&-]{1,40})$/);
    if (m) out.illustrator = m[1]!.trim();
  }
  // the rule box names the kind of card even when the stylised "ex" / "V" logo after the name is not read:
  // "When your Pokémon ex is Knocked Out", "Pokémon ex rule", "VSTAR rule"
  const rule = clean.map((l) => l.match(/\bpokemon[ -]?(ex|gx|vmax|vstar|v)\b(?= is knocked| rule)|\b(vmax|vstar|v) rule\b/)).find(Boolean);
  const suffix = rule ? (rule[1] ?? rule[2])! : null;
  // "When your Mega Evolution Pokémon ex is Knocked Out": a Mega card ("Mega Rayquaza ex")
  // (OCR often breaks that sentence over two lines; the "Mega Evolution ex rule" label says the same)
  const mega = suffix === 'ex' && clean.some((l) => /\bmega evolution (pokemon )?ex\b|^when your mega evolution$/.test(l));

  // "Mega Charizard X ex" inside a longer line the OCR merged ("stage 2 evolves from charmeleon mega charizard x ex hp360")
  for (const l of clean) {
    const m = l.match(/\bmega [a-z][a-z'.-]+(?: [xy])?(?: ex)?\b/);
    if (m && !/\bmega evolution\b|\bmega evolved\b/.test(m[0]) && !out.names.includes(m[0])) out.names.push(m[0]);
  }

  for (const raw of clean) {
    let l = raw
      .replace(/^(stage\s*[12]\s*)?evolves from [a-z'.-]+\s*/, '') // "evolves from charmeleon mega charizard x ex" on one line
      .replace(/\bhp\s*\d+|\d+\s*hp\b/g, ' ')                // "hp 200", "120 hp"
      .replace(/^(basic|stage\s*[12]|tera)\b\s*/, '')       // "basic pikachu ex" on one line ("Mega Rayquaza ex" keeps its Mega)
      .replace(/[^a-z0-9'&.\- ]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (l.length < 3 || l.length > 32) continue;
    if (NOT_NAME.has(l) || RULE_WORDS.test(l)) continue;
    if (/^(illus|evolves|put .* on)/.test(l)) continue;
    // "Mega Evolution ex rule", "The Mega-Evolved form of Charizard": card furniture, not the name
    if (/\brule$|\bevolved form\b|\bform of$/.test(l)) continue;
    // a name has letters and at most a short digit suffix ("porygon2", "pikachu v-union")
    if ((l.match(/[a-z]/g) ?? []).length < 3) continue;
    if (/\d{2,}/.test(l)) continue;
    if (l.split(' ').length > 4) continue;
    if (!out.names.includes(l)) out.names.push(l);
  }
  // "pidgeot" read, the rule box says ex: the card is "pidgeot ex", not the plain Pidgeot of other sets
  if (suffix) out.names = [...new Set(out.names.map((n) => (n.endsWith(` ${suffix}`) ? n : `${n} ${suffix}`)))];
  if (mega) out.names = [...new Set(out.names.map((n) => (n.startsWith('mega ') ? n : `mega ${n}`)))];
  // "The Mega-Evolved form of Greninja" (often split after "form of"): the card is "Mega Greninja ex",
  // even when the stylised name on a gold card cannot be read
  for (let i = 0; i < clean.length; i++) {
    const m = clean[i]!.match(/mega[\s-]*evolved form(?: of)?(?:\s+([a-z][a-z'.]+))?/);
    if (!m) continue;
    const base = m[1] ?? clean[i + 1]?.match(/^[a-z][a-z'.]+/)?.[0];
    if (!base || ['the', 'of'].includes(base)) continue;
    const full = `mega ${base} ex`;
    // the title was read too ("mega charizard x ex"): it is more precise, keep it first
    if (out.names.some((n) => n.startsWith(`mega ${base} `) && n !== full)) { if (!out.names.includes(full)) out.names.push(full); break; }
    out.names = [full, ...out.names.filter((n) => n !== full)];
    break;
  }
  out.names = out.names.slice(0, 6);
  return out;
}
