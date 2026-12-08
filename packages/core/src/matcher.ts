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
  /** year the set came out: a title dated years later ("2021", "2026") is a reprint, not this card */
  releaseYear?: number | null;
  /** catalog rarity ("Special Illustration Rare"); tells same-name cards of one set apart on slab labels */
  rarity?: string | null;
}

export interface TitleNumbers {
  /** "4/102" → { number: '4', total: 102 }; "TG23/TG30" → { number: 'tg23', total: null } */
  pairs: { number: string; total: number | null }[];
  /** "#58", "No. 58", "# 58" */
  hashed: string[];
  /** bare numbers ("Lugia V 186 Silver Tempest"): only trusted next to the set's name */
  bare: string[];
}

export function extractNumbers(title: string): TitleNumbers {
  const t = normalizeName(title);
  const pairs: TitleNumbers['pairs'] = [];
  // any non-alphanumeric around the pair: "[PBL - 114/084]NM", "114/103- Delta", "137/103🔥SIR"
  for (const m of t.matchAll(/(?:^|[^a-z0-9/])([a-z]{0,4}\d{1,4}[a-z]?)\s*\/\s*([a-z]{0,4})(\d{1,4})(?![0-9/])/g)) {
    pairs.push({ number: normalizeNumber(m[1]!), total: m[2] ? null : Number(m[3]) });
  }
  const hashed: string[] = [];
  for (const m of t.matchAll(/(?:#\s?|\bno\.?\s?)([a-z]{0,4}\d{1,4})\b/g)) hashed.push(normalizeNumber(m[1]!));
  // promo-style codes without slash: SVP085, SWSH050, TG23, GG44, SM210, XY124, BW54
  for (const m of t.matchAll(/\b((?:svp|swsh|sm|xy|bw|tg|gg|rc|sv)\d{1,3})\b/g)) hashed.push(normalizeNumber(m[1]!));
  // a bare number that is not a grade, HP, a count, a year or a cert: "2022 Silver Tempest 186 Lugia V PSA 5"
  const bare: string[] = [];
  for (const m of t.matchAll(/(?:^|[\s(])(\d{1,3})(?=$|[\s)])/g)) {
    const before = t.slice(0, m.index! + m[0].length - m[1]!.length).trimEnd();
    const after = t.slice(m.index! + m[0].length).trimStart();
    if (/[#.]$/.test(before)) continue;
    if (/(?:^|\s)(psa|bgs|cgc|sgc|tag|ace|beckett|grade[ds]?|graded|gem|mint|mt|nm|ex|vg|pr|good|poor|pristine|pop|lv\.?|level|x|stage|hp|kp|ps|age|of|\+)$/.test(before)) continue;
    if (/^((hp|kp|ps|pv|x)\b|%|cards?|karten|st(ü|u)ck|pcs|subs?|surface|\+|\/|\.\d|,\d|-\d)/.test(after)) continue;
    bare.push(normalizeNumber(m[1]!));
  }
  return { pairs, hashed, bare };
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
// "Classic Sammlung" / "Collezione Classica": eBay DE/IT titles; "CCC": TCGplayer's code for the Celebrations one
const CLASSIC = /\b(classic (coll(?:ection)?|sammlung|collezione|coleccion)|collezione classica|ccc)\b/;
const isReprintSet = (setName: string) => setName.includes('classic collection');
// "30C": TCGplayer's code; "30 Jahre" / "30 Years" / "30 anni": how sellers name the 30th anniversary
const THIRTY = /\b(30th|30c|30 (?:jahre|years|anni))\b/;
/** how surely the title names this reprint set: 'specific' (its anniversary is named), 'generic', or null */
function reprintFit(setName: string, title: string): 'specific' | 'generic' | null {
  const is30 = setName.includes('30th');
  // the 2021 and the 2026 collections reprint the same cards: the other anniversary named means the other set
  if (is30 ? /\b(25th|celebrations)\b/.test(title) && !THIRTY.test(title) : THIRTY.test(title)) return null;
  const year = is30 ? THIRTY : /\b(celebrations?|25th|gran fiesta|feierlichkeiten)\b/;
  if (year.test(title) && (CLASSIC.test(title) || !setName.includes('30th'))) return 'specific';
  return CLASSIC.test(title) ? 'generic' : null;
}
/** a title naming a reprint or an anniversary set: the plain original printing is not meant */
const namesReprint = (title: string) => CLASSIC.test(title) || THIRTY.test(title) || /\b(celebrations?|25th|gran fiesta|grand party|feierlichkeiten)\b/.test(title);
const ANNIVERSARY_SET = /celebration|mcdonald/;

const VARIANT_SUFFIX = new Set(['v', 'vmax', 'vstar', 'gx', 'ex', 'break', 'lv', 'prime', 'legend']);
/** Words before a Pokémon's name that make another card: "Dark Charizard", "Shining Charizard", "Lance's Charizard". */
/** "Ascended Hero's", "McDonald's", "Champion's Path": an apostrophe-s that is not a trainer owning the card. */
const NOT_OWNER = new Set(["hero's", "heroe's", "mcdonald's", "champion's", "collector's", "nintendo's", "world's", "pokemon's", "children's", "kid's", "kids'"]);
const OWNER_PREFIX = new Set(['dark', 'light', 'shining', 'radiant', 'mega', 'm', 'galarian', 'alolan', 'hisuian', 'paldean', 'shadow', 'team']);

/** The title token right before the card's name tokens, if the name appears as a run. */
function tokenBeforeName(title: string[], name: string[]): string | undefined {
  if (!name.length) return undefined;
  for (let i = 1; i + name.length <= title.length; i++) {
    if (name.every((tk, j) => title[i + j] === tk)) return title[i - 1];
  }
  return undefined;
}

/** Years a title names ("1999", "2021"; "1999-2000" gives both). */
const titleYears = (title: string) => [...title.matchAll(/(?:^|[^0-9])((?:199|20[0-3])\d)(?![0-9])/g)].map((m) => Number(m[1]));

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

/**
 * Slab-label and shorthand names of sets: PSA prints Base Set as "1999 POKEMON GAME", Base Set 2 as "BASE II";
 * sellers write "Base 2", "Base Unlimited".
 */
export function setAliases(titleNorm: string): string {
  return titleNorm
    .replace(/\bbase (?:set )?(?:ii|2)\b(?!\s*\/\s*\d)/g, 'base set 2')
    .replace(/\b(199\d) pokemon (?:game|spiel)\b(?! base)/g, '$1 pokemon base set')
    .replace(/\bbase (unlimited|shadowless|1st edition)\b/g, 'base set $1');
}

/** The title names this rarity (slab labels: "SPECIAL ILLUSTRATION RARE", "SIR", "MEGA HYPER RARE"). */
function namesRarity(rarity: string | null | undefined, t: string): boolean {
  if (!rarity) return false;
  const r = normalizeName(rarity);
  if (r.includes('special illustration')) return /\b(special illustration|sir|sar)\b/.test(t);
  if (r.includes('mega hyper')) return /\b(mega hyper|mhr)\b/.test(t);
  if (r.includes('hyper')) return /\b(hyper rare|hr|gold)\b/.test(t) && !/\bmega hyper\b/.test(t);
  if (r.includes('illustration')) return /\b(illustration rare|ir|ar)\b/.test(t) && !/\bspecial illustration\b/.test(t);
  if (r.includes('double rare')) return /\b(double rare|rr)\b/.test(t);
  if (r.includes('secret')) return /\b(secret|alt(ernate)? art)\b/.test(t);
  if (r.includes('ultra')) return /\b(ultra rare|full art)\b/.test(t) && !/\b(secret|alt(ernate)?|special)\b/.test(t);
  return t.includes(r);
}

/** The title contains the phrase as whole words ("dragon" is not in "dragonite"). */
const hasPhrase = (t: string, phrase: string) => {
  let i = t.indexOf(phrase);
  while (i >= 0) {
    // a plural counts: "30th Celebrations" names "30th Celebration"
    // "Base Set 2/102" is Base Set's card #2, not Base Set 2
    if (!/[a-z0-9]/.test(t[i - 1] ?? '') && /^s?(?![a-z0-9])(?!\s*\/\s*\d)/.test(t.slice(i + phrase.length))) return true;
    i = t.indexOf(phrase, i + 1);
  }
  return false;
};

const ENERGY_CARD = /\b(fire|water|grass|lightning|psychic|fighting|darkness|metal|fairy|colou?rless|basic) energy\b/;
const LETTER_COLOR: Record<string, string> = { g: 'green', r: 'red', b: 'blue' };

export function matchListing(title: string, candidates: MatchCandidate[], opts: MatchOptions = {}): MatchResult {
  if (!candidates.length) return { candidate: null, confidence: 0, reason: 'no candidates' };
  // "Jumpluff … nicht Lugia": the word after "not" is what the listing is not
  const titleList = tokenize(title).filter((tk, i, all) => !/^(nicht|not|no)$/.test(all[i - 1] ?? '') || /^\d/.test(tk));
  const titleTokens = new Set(titleList);
  const titleNorm = setAliases(normalizeName(title));
  const nums = extractNumbers(title);
  const otherSets = opts.setNames ?? [];
  const years = titleYears(titleNorm);
  const gold = /\bgold\b/.test(titleNorm) && !/\bgold ?(star|w|stamp(ed)?|border|label)\b/.test(titleNorm);
  const energyCard = ENERGY_CARD.test(titleNorm);
  // a bare number inside a set name ("Base Set 2", "151") is the set's, not the card's
  const setFree = [...otherSets].sort((a, b) => b.length - a.length).reduce((acc, n) => (hasPhrase(acc, n) ? acc.split(n).join(' ') : acc), titleNorm);

  const scored = candidates.map((c) => {
    let score = 0;
    const why: string[] = [];
    const nameTokens = tokenize(c.name);
    const present = nameTokens.filter((tk) => titleTokens.has(tk)).length;
    if (present === nameTokens.length) { score += 0.45; why.push('name'); }
    else if (present / nameTokens.length >= 0.5) { score += 0.2; why.push('partial-name'); }
    else return { c, score: 0, why: 'name missing' };
    const missing = nameTokens.filter((tk) => !titleTokens.has(tk));
    if (missing.some((tk) => VARIANT_SUFFIX.has(tk))) {
      const next = tokenAfterName(titleList, nameTokens.filter((tk) => !VARIANT_SUFFIX.has(tk)));
      if (next && VARIANT_SUFFIX.has(next)) return { c, score: 0, why: `other variant ${next}` };
    }

    // "Lance's Charizard", "Shining Charizard", "Charizard V": another card of the same Pokémon
    // "Mega Charizard X ex" holds "Charizard … ex" apart: look before the first name token too
    const before = tokenBeforeName(titleList, nameTokens) ?? tokenBeforeName(titleList, nameTokens.slice(0, 1));
    const owner = before && ((before.endsWith("'s") && !NOT_OWNER.has(before)) || OWNER_PREFIX.has(before)) && !nameTokens.includes(before);
    const after = tokenAfterName(titleList, nameTokens);
    const variant = after && VARIANT_SUFFIX.has(after) && !nameTokens.includes(after);
    // "Mega Charizard X ex" is not "Mega Charizard Y ex"
    const xy = nameTokens.findIndex((tk) => tk === 'x' || tk === 'y');
    if (xy > 0) {
      const other = nameTokens[xy] === 'x' ? 'y' : 'x';
      if (titleList.some((tk, i) => tk === other && titleList[i - 1] === nameTokens[xy - 1])) return { c, score: 0, why: 'other x/y' };
    }
    // "Fire Energy (#11 Charizard Stamped)" is the energy card
    if (energyCard && !nameTokens.includes('energy')) return { c, score: 0, why: 'energy card' };

    // a title dated years after the set came out names a reprint (a Base Set card "2021" is the Celebrations one)
    if (c.releaseYear) {
      if (years.length && !years.some((y) => y <= c.releaseYear! + 1)) return { c, score: 0, why: 'later year' };
    }

    const setName = normalizeName(c.setName);
    // vintage cards and Classic Collection reprints were never printed in gold: a "gold" one is a fan-made metal card
    if (gold && (isReprintSet(setName) || (c.releaseYear != null && c.releaseYear < 2010))) return { c, score: 0, why: 'gold' };
    if (isReprintSet(setName)) {
      // its own numbers ("CC002") are not printed the way sellers write them: the set name decides
      const fit = reprintFit(setName, titleNorm);
      if (!fit) return { c, score: 0, why: 'not the reprint' };
      if (owner || variant) return { c, score: 0, why: 'another card' };
      // a number in the title must be the original's ("4/102"), as one of the candidates has it
      if (nums.pairs.length && !candidates.some((o) => !isReprintSet(normalizeName(o.setName)) && normalizeName(o.name) === normalizeName(c.name)
        && nums.pairs.some((p) => p.number === o.numberNormalized && (p.total == null || o.setOfficialCount == null || p.total === o.setOfficialCount)))) {
        return { c, score: 0, why: 'not the original number' };
      }
      score += fit === 'specific' ? 0.5 : 0.3; why.push(`reprint-${fit}`);
      return { c, score, why: why.join('+') };
    }
    if (namesReprint(titleNorm) && !ANNIVERSARY_SET.test(setName)) return { c, score: 0, why: 'reprint' };

    const pair = nums.pairs.find((p) => p.number === c.numberNormalized);
    // lettered cards ("Mew B" of 30th Celebration): sellers write "B/RGB" or the colour
    const letter = /^[a-z]$/.test(c.numberNormalized) ? c.numberNormalized : null;
    const letterPair = !!letter && new RegExp(`(^|[^a-z0-9])${letter} ?/ ?rgb\\b`).test(titleNorm);
    const letterColor = !!letter && !!LETTER_COLOR[letter] && new RegExp(`\\b${LETTER_COLOR[letter]}\\b`).test(titleNorm);
    if (letterPair) {
      score += 0.55; why.push('letter-number');
    } else if (letterColor && !/\b[grb] ?\/ ?rgb\b/.test(titleNorm) && !nums.hashed.length && !nums.pairs.length) {
      score += 0.3; why.push('letter-colour');
    } else if (pair) {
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
    } else if (nums.hashed.length && !letterColor) {
      // "#75 Charizard Spirit Link", "SWSH261": a number that is not this card's
      score -= 0.2; why.push('hash-mismatch');
    }

    // "Charizard V 001/030" is not the card "Charizard": a mechanic suffix right after the name that the name lacks
    if (variant) { score -= 0.5; why.push(`variant-${after}`); }
    if (owner) { score -= 0.5; why.push(`owner-${before}`); }

    // "Base Set" is not named by "Base Set 2"
    const ownSet = setName.length > 2 && hasPhrase(titleNorm, setName)
      && !otherSets.some((n) => n !== setName && n.includes(setName) && hasPhrase(titleNorm, n));
    const ownCode = !!c.ptcgoCode && titleTokens.has(c.ptcgoCode.toLowerCase());
    if (ownSet) { score += 0.15; why.push('set-name'); }
    else if (otherSets.some((n) => n !== setName && !setName.includes(n) && hasPhrase(titleNorm, n))) { score -= 0.3; why.push('other-set'); }
    else if (ownCode) { score += 0.1; why.push('set-code-as-set'); }
    if (ownCode) { score += 0.05; why.push('set-code'); }
    // "Vaporeon … Black Star Promo 168": a promo, not this set's card
    if (/\bblack ?star promos?\b/.test(titleNorm) && !setName.includes('promo')) { score -= 0.3; why.push('promo'); }
    // slab-label style "2023 POKEMON 151 #199 CHARIZARD EX": a hashed number plus the set is as good as "199/165"
    if ((ownSet || ownCode) && !pair && nums.hashed.includes(c.numberNormalized)) { score += 0.1; why.push('hash+set'); }
    // "2022 Silver Tempest 186 Lugia V": a bare number counts next to the set's name or code
    const numbered = !!pair || nums.hashed.includes(c.numberNormalized) || letterPair || letterColor;
    const bareHit = !numbered && !nums.pairs.length && (ownSet || ownCode)
      && extractNumbers(setFree.split(setName).join(' ').split(normalizeName(c.name)).join(' ')).bare.includes(c.numberNormalized);
    if (bareHit) { score += 0.4; why.push('bare-number+set'); }
    // "1999 … #4": the year the set came out tells Base Set from Base Set 2
    if (!pair && (numbered || bareHit) && c.releaseYear && years.includes(c.releaseYear)) { score += 0.15; why.push('year'); }
    // slab labels without a number ("2026 ASCENDED HEROES SPECIAL ILLUSTRATION RARE MEGA DRAGONITE EX"): the set
    // plus the name is enough when no other card of that name is in the set, or the rarity tells them apart
    const otherInSet = nums.hashed.some((h) => candidates.some((o) => o.id !== c.id && normalizeName(o.setName) === setName && o.numberNormalized === h));
    if (!numbered && !bareHit && !nums.pairs.length && !otherInSet && (ownSet || ownCode) && present === nameTokens.length && !owner && !variant) {
      const same = candidates.filter((o) => o.id !== c.id && normalizeName(o.setName) === setName && normalizeName(o.name) === normalizeName(c.name));
      if (!same.length || (namesRarity(c.rarity, titleNorm) && !same.some((o) => namesRarity(o.rarity, titleNorm)))) {
        score += 0.15; why.push(same.length ? 'rarity-in-set' : 'only-one-in-set');
      }
    }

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
