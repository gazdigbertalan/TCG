import { normalizeName, normalizeNumber } from './text.js';

/** What the matcher needs to know about a catalog card. */
export interface MatchCandidate {
  id: string;
  name: string;
  /** normalised, e.g. '25', 'tg23' */
  numberNormalized: string;
  setName: string;
  setOfficialCount: number | null;
  ptcgoCode?: string | null;
}

export interface TitleNumbers {
  /** "4/102" → { number: '4', total: 102 }; "TG23/TG30" → { number: 'tg23', total: null } */
  pairs: { number: string; total: number | null }[];
  /** "#58", "No. 58" */
  hashed: string[];
}

export function extractNumbers(title: string): TitleNumbers {
  const t = normalizeName(title);
  const pairs: TitleNumbers['pairs'] = [];
  // any non-alphanumeric around the pair: "[PBL - 114/084]NM", "114/103- Delta", "137/103🔥SIR"
  for (const m of t.matchAll(/(?:^|[^a-z0-9/])([a-z]{0,4}\d{1,4}[a-z]?)\s*\/\s*([a-z]{0,4})(\d{1,4})(?![0-9/])/g)) {
    pairs.push({ number: normalizeNumber(m[1]!), total: m[2] ? null : Number(m[3]) });
  }
  const hashed: string[] = [];
  for (const m of t.matchAll(/(?:#|\bno\.?\s?)([a-z]{0,4}\d{1,4})\b/g)) hashed.push(normalizeNumber(m[1]!));
  // promo-style codes without slash: SVP085, SWSH050, TG23, GG44, SM210, XY124, BW54
  for (const m of t.matchAll(/\b((?:svp|swsh|sm|xy|bw|tg|gg|rc|sv)\d{1,3})\b/g)) hashed.push(normalizeNumber(m[1]!));
  return { pairs, hashed };
}

export interface MatchResult {
  candidate: MatchCandidate | null;
  confidence: number;
  reason: string;
}

const tokenize = (s: string) => normalizeName(s).replace(/[^a-z0-9δ'\s-]/g, ' ').split(/[\s-]+/).filter(Boolean);

/** Mechanic suffixes that make a different card of the same Pokémon. */
/**
 * Classic Collection reprints (Celebrations 2021, 30th 2026) carry the original card's number: the Celebrations
 * Charizard says "4/102" like Base Set's. A title naming the reprint belongs to the reprint set's card, never to the
 * original; a title that does not name it is not the reprint.
 */
const CLASSIC = /\bclassic coll(?:ection)?\b/;
const isReprintSet = (setName: string) => setName.includes('classic collection');
/** how surely the title names this reprint set: 'specific' (its anniversary is named), 'generic', or null */
function reprintFit(setName: string, title: string): 'specific' | 'generic' | null {
  const year = setName.includes('30th') ? /\b30th\b/ : /\b(celebrations?|25th)\b/;
  if (year.test(title) && (CLASSIC.test(title) || !setName.includes('30th'))) return 'specific';
  return CLASSIC.test(title) ? 'generic' : null;
}
/** a title naming a reprint or an anniversary set: the plain original printing is not meant */
const namesReprint = (title: string) => CLASSIC.test(title) || /\b(celebrations?|25th anniversary)\b/.test(title);
const ANNIVERSARY_SET = /celebration|mcdonald/;

const VARIANT_SUFFIX = new Set(['v', 'vmax', 'vstar', 'gx', 'ex', 'break', 'lv', 'prime', 'legend']);

/** The title token right after the card's name tokens (in order), if the name appears as a run. */
function tokenAfterName(title: string[], name: string[]): string | undefined {
  if (!name.length) return undefined;
  for (let i = 0; i + name.length <= title.length; i++) {
    if (name.every((tk, j) => title[i + j] === tk)) return title[i + name.length];
  }
  return undefined;
}

/**
 * Pick the catalog card a listing title refers to, from a candidate list
 * (usually: cards whose name appears in the search query that produced the listing).
 * Pure function — the caller fetches candidates from the DB.
 */
export interface MatchOptions {
  /** Every set name in the catalog: a title naming another set ("Temporal Forces") is likely another card */
  setNames?: string[];
}

/** Series names reused as a base-set name: titles quote them as the era, not as the set. */
const SERIES_NAMES = /^(mega evolution|scarlet & violet|sword & shield|sun & moon|black & white|xy|diamond & pearl|heartgold & soulsilver)\b/;

/** Normalised set names worth looking for in a title (long enough not to hit ordinary words or numbers). */
export function titleSetNames(names: string[]): string[] {
  return [...new Set(names.map(normalizeName))].filter((n) => n.length >= 6 && /[a-z]{4}/.test(n) && !SERIES_NAMES.test(n));
}

export function matchListing(title: string, candidates: MatchCandidate[], opts: MatchOptions = {}): MatchResult {
  if (!candidates.length) return { candidate: null, confidence: 0, reason: 'no candidates' };
  const titleList = tokenize(title);
  const titleTokens = new Set(titleList);
  const titleNorm = normalizeName(title);
  const nums = extractNumbers(title);
  const otherSets = opts.setNames ?? [];

  const scored = candidates.map((c) => {
    let score = 0;
    const why: string[] = [];
    const nameTokens = tokenize(c.name);
    const present = nameTokens.filter((tk) => titleTokens.has(tk)).length;
    if (present === nameTokens.length) { score += 0.45; why.push('name'); }
    else if (present / nameTokens.length >= 0.5) { score += 0.2; why.push('partial-name'); }
    else return { c, score: 0, why: 'name missing' };

    const setName = normalizeName(c.setName);
    if (isReprintSet(setName)) {
      // its own numbers ("CC002") are not printed the way sellers write them: the set name decides
      const fit = reprintFit(setName, titleNorm);
      if (!fit) return { c, score: 0, why: 'not the reprint' };
      score += fit === 'specific' ? 0.5 : 0.3; why.push(`reprint-${fit}`);
      return { c, score, why: why.join('+') };
    }
    if (namesReprint(titleNorm) && !ANNIVERSARY_SET.test(setName)) return { c, score: 0, why: 'reprint' };

    const pair = nums.pairs.find((p) => p.number === c.numberNormalized);
    if (pair) {
      score += 0.35; why.push('number');
      if (pair.total != null && c.setOfficialCount != null) {
        if (pair.total === c.setOfficialCount) { score += 0.2; why.push('set-size'); }
        // secret rares: number > set size, total still the set size → fine; other total = other set
        else { score -= 0.25; why.push('set-size-mismatch'); }
      }
    } else if (nums.hashed.includes(c.numberNormalized)) {
      score += 0.3; why.push('hash-number');
    } else if (nums.pairs.length) {
      // title has a different card number → almost certainly another card
      score -= 0.4; why.push('number-mismatch');
    }

    // "Charizard V 001/030" is not the card "Charizard": a mechanic suffix right after the name that the name lacks
    const after = tokenAfterName(titleList, nameTokens);
    if (after && VARIANT_SUFFIX.has(after) && !nameTokens.includes(after)) { score -= 0.5; why.push(`variant-${after}`); }

    const ownSet = setName.length > 2 && titleNorm.includes(setName);
    if (ownSet) { score += 0.15; why.push('set-name'); }
    else if (otherSets.some((n) => n !== setName && !setName.includes(n) && titleNorm.includes(n))) { score -= 0.3; why.push('other-set'); }
    if (c.ptcgoCode && titleTokens.has(c.ptcgoCode.toLowerCase())) { score += 0.05; why.push('set-code'); }

    return { c, score, why: why.join('+') };
  }).sort((a, b) => b.score - a.score);

  const best = scored[0]!;
  const second = scored[1];
  if (best.score <= 0) return { candidate: null, confidence: 0, reason: best.why };
  // ambiguity penalty: two candidates almost equally good (e.g. same name, no number in title)
  const margin = second ? best.score - second.score : best.score;
  let confidence = Math.min(1, best.score);
  if (margin < 0.1) confidence = Math.min(confidence, 0.5);
  return { candidate: best.c, confidence: Math.round(confidence * 100) / 100, reason: best.why };
}
