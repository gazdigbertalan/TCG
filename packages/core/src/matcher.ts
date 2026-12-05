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
  for (const m of t.matchAll(/(?:^|[\s#(])([a-z]{0,4}\d{1,4}[a-z]?)\s*\/\s*([a-z]{0,4})(\d{1,4})(?=[\s),.]|$)/g)) {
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

/**
 * Pick the catalog card a listing title refers to, from a candidate list
 * (usually: cards whose name appears in the search query that produced the listing).
 * Pure function — the caller fetches candidates from the DB.
 */
export function matchListing(title: string, candidates: MatchCandidate[]): MatchResult {
  if (!candidates.length) return { candidate: null, confidence: 0, reason: 'no candidates' };
  const titleTokens = new Set(tokenize(title));
  const titleNorm = normalizeName(title);
  const nums = extractNumbers(title);

  const scored = candidates.map((c) => {
    let score = 0;
    const why: string[] = [];
    const nameTokens = tokenize(c.name);
    const present = nameTokens.filter((tk) => titleTokens.has(tk)).length;
    if (present === nameTokens.length) { score += 0.45; why.push('name'); }
    else if (present / nameTokens.length >= 0.5) { score += 0.2; why.push('partial-name'); }
    else return { c, score: 0, why: 'name missing' };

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

    const setName = normalizeName(c.setName);
    if (setName.length > 2 && titleNorm.includes(setName)) { score += 0.15; why.push('set-name'); }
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
