import { gradeKey, type GradeKey, type Grader } from './grade.js';

export interface GradingAspects {
  /** eBay item specific "Professional Grader", e.g. "Professional Sports Authenticator (PSA)" */
  grader?: string | null;
  /** eBay item specific "Grade", e.g. "10", "9.5" */
  grade?: string | null;
  /** eBay item specific "Certification Number" */
  cert?: string | null;
  /** eBay conditionId: 2750 = Graded, 4000 = Ungraded (trading card categories) */
  conditionId?: string | null;
}

export interface GradingResult {
  grader: Grader | null;
  grade: number | null;
  gradeKey: GradeKey;
  certNo: string | null;
  /** 0..1 — how sure we are about grader AND grade (or about it being raw) */
  confidence: number;
  /** Why the result looks the way it does; useful for debugging and tests */
  reason: string;
  /** Special labels, e.g. BGS Black Label, CGC Pristine */
  label: 'black_label' | 'pristine' | null;
}

const GRADER_ALIASES: [RegExp, Grader][] = [
  [/\bPSA\b|PROFESSIONAL SPORTS AUTHENTICATOR/, 'PSA'],
  [/\bBGS\b|\bBECKETT\b/, 'BGS'],
  [/\bCGC\b|CERTIFIED GUARANTY/, 'CGC'],
  [/\bSGC\b|SPORTSCARD GUARANTY/, 'SGC'],
  [/\bTAG\b(?= *(GRADED|GRADING|\d|GEM|PRISTINE|MINT|SLAB))/, 'TAG'],
  [/\bACE\b(?= *(GRADED|GRADING|\d|GEM|MINT|SLAB))/, 'ACE'],
];
const GRADER_TOKEN = '(PSA|BGS|BECKETT|CGC|SGC|TAG|ACE)';
/** Words slab labels and sellers put between the grader and the grade. */
const QUALITY = 'GEM ?(?:MINT|MT)|MINT|MT|PRISTINE|PERFECT|BLACK ?LABEL|BLUE ?LABEL|GRADED|GRADE|NM[-/ ]?(?:MT|MINT)|NEAR MINT|NM|EX[-/ ]?(?:MT|NM)|EXCELLENT|EX|VG[-/ ]?EX|VERY GOOD|VG|GOOD|GD|POOR|PR|FAIR|FR|AUTHENTIC';

/** Phrases that mention a grader but describe an UNGRADED card. */
const RAW_PHRASES: RegExp[] = [
  /\bUN-?GRADED\b/,
  /\b(NOT|NON|NO)[ -]?(GRADED|PSA|BGS|CGC|SGC|SLABBED)\b/,
  /\bRAW\b/,
  /\b(PSA|BGS|CGC|SGC|GRADE|GRADING|GEM)[ -]?(READY|CANDIDATE|WORTHY|POTENTIAL|QUALITY)\b/,
  /\b(PSA|BGS|CGC|SGC|GRADE) ?\d{1,2}(\.\d)? ?(READY|CANDIDATE|WORTHY|POTENTIAL|QUALITY|CONTENDER)\b/,
  /\b(READY|SEND|PERFECT|GREAT|IDEAL) (TO|FOR) (PSA|BGS|CGC|SGC|GRAD)/,
  /\b(POTENTIAL|POSSIBLE|FUTURE|LIKELY|EASY|SOLID) (PSA|BGS|CGC|SGC|GEM|\d)/,
  /\b(LIKE|COULD|WOULD|SHOULD|MIGHT|WILL) (BE )?(PSA|BGS|CGC|SGC|GRADE|GEM)/,
  /\b(PSA|BGS|CGC|SGC) ?\d{1,2}(\.\d)? ?\?/,
  /\bPRE[ -]?GRADE/,
  /\bMINT\? ?\b/,
];

/** Smaller graders and "Grade 9" without a grader: graded, but not a grade key we compare (each sells apart). */
const OTHER_GRADER = /\b(PCA|DSG|MGC|AGS|GMA|PCG|TGA|EGS|AOG|CGA|GSG|PGS|ARS|TOC|CGG|CCIC|OCE|AI ?GRAD(?:E|ED|ING)|ARENA ?CLUB|GET ?GRADED|GRAAD|GRAD|GRADO|GRADE)[ :#-]*\d{1,2}(?:[.,]\d)?\b/;

/** Not a card at all (slab without card etc.) — handled by listing filter, but keep grading honest. */
const EMPTY_SLAB = /\b(EMPTY SLAB|SLAB ONLY|CASE ONLY|EMPTY CASE|LABEL ONLY)\b/;

const TOKEN_GRADER: Record<string, Grader> = { PSA: 'PSA', BGS: 'BGS', BECKETT: 'BGS', CGC: 'CGC', SGC: 'SGC', TAG: 'TAG', ACE: 'ACE' };

function aspectGrader(v: string | null | undefined): Grader | null {
  if (!v) return null;
  const u = v.toUpperCase().trim();
  if (TOKEN_GRADER[u]) return TOKEN_GRADER[u];
  for (const [re, g] of GRADER_ALIASES) if (re.test(u)) return g;
  return null;
}

function validGrade(grader: Grader, n: number): boolean {
  if (!Number.isFinite(n) || n < 1 || n > 10) return false;
  const half = Math.round(n * 2) / 2 === n;
  if (!half) return false;
  // PSA uses half grades only from 1.5 to 8.5; no 9.5
  if (grader === 'PSA' && n === 9.5) return false;
  return true;
}

function result(grader: Grader | null, grade: number | null, certNo: string | null, confidence: number, reason: string, label: GradingResult['label'] = null): GradingResult {
  return { grader, grade, gradeKey: gradeKey(grader, grade), certNo, confidence, reason, label };
}

/**
 * Extract grader + grade from a listing title, using structured eBay data first.
 *
 *   "Charizard 4/102 Base Set PSA 9 MINT"       → PSA:9
 *   "2023 Pokemon 151 Mew ex #205 BGS 9.5 Gem"   → BGS:9.5
 *   "Charizard Holo PSA 10 READY!! Pack fresh"   → raw (grading bait)
 */
export function parseGrading(title: string, aspects: GradingAspects = {}): GradingResult {
  // "BGS 9,5" is 9.5: keep decimal commas before commas turn into spaces
  const t = ` ${title.toUpperCase().replace(/(\d),(\d)/g, '$1.$2').replace(/[|,;()[\]{}!*~]+/g, ' ').replace(/\s+/g, ' ')} `;

  const certMatch = t.match(/\bCERT(?:IFICATION)?(?: ?(?:NO|NUMBER|#))?[ :#.]*(\d{7,10})\b/);
  const certNo = aspects.cert?.trim() || certMatch?.[1] || null;
  const label: GradingResult['label'] = /\bBLACK ?LABEL\b/.test(t) ? 'black_label' : /\bPRISTINE\b/.test(t) ? 'pristine' : null;

  if (EMPTY_SLAB.test(t)) return result(null, null, null, 0.3, 'empty slab / case only');

  // 1) Structured data from the marketplace wins when complete.
  const ag = aspectGrader(aspects.grader);
  const agNum = aspects.grade != null ? Number(String(aspects.grade).replace(',', '.').match(/\d{1,2}(\.\d)?/)?.[0]) : NaN;
  if (ag && validGrade(ag, agNum)) return result(ag, agNum, certNo, 0.99, 'item specifics', label);
  // "PSA Authenticated", "BGS Authentic Altered": slabbed without a number grade
  if (/\b(PSA|BGS|BECKETT|CGC|SGC)\b.*\bAUTHENTI(C|CATED)\b|\bAUTHENTIC ALTERED\b/.test(t) && !/\b(PSA|BGS|CGC|SGC) ?\d/.test(t)) {
    return result(aspectGrader(t.match(/\b(PSA|BGS|BECKETT|CGC|SGC)\b/)?.[1]) ?? null, null, certNo, 0.3, 'graded but grade unknown');
  }
  // sellers tick "Ungraded" on slabs too: a clear grade in the title still wins, less surely
  const ungradedAspect = aspects.conditionId === '4000' && !ag;

  // 2) Title: grading bait ("PSA 10 ready", "not graded") means raw.
  // "BGS 8.5 - No PSA", "ACE 10 - Not PSA": the grader named is not this slab's, another may be
  const negated = new Set([...t.matchAll(/\b(?:NOT|NON|NO)[ -]?(PSA|BGS|CGC|SGC)\b/g)].map((m) => m[1]!));
  const rawPhrase = RAW_PHRASES.find((re) => re.test(negated.size ? t.replace(/\b(?:NOT|NON|NO)[ -]?(?:PSA|BGS|CGC|SGC)\b( ?\d{1,2}(?:\.\d)?)?/g, ' ') : t));

  // Grader immediately followed by an optional quality word then a number:
  // "PSA 10", "PSA10", "PSA GEM MT 10", "BGS 9.5", "CGC PRISTINE 10", "BECKETT BLACK LABEL 10", "PSA: 9"
  // also the label's words between grader and number: "PSA NM 7", "CGC EX/NM 6.5", "CGC Excellent+ 5.5", "PSA VG-EX 4"
  const gradeRe = new RegExp(`\\b${GRADER_TOKEN}[ :#-]*(?:(?:${QUALITY})\\+?[ :#-]*){0,2}(\\d{1,2}(?:[.,]\\d)?)(?![\\d/])`, 'g');
  // Reverse order: "GEM MINT 10 PSA", "10 PSA"
  const reverseRe = new RegExp(`(?:^|\\s)(\\d{1,2}(?:[.,]\\d)?) ?(?:GEM ?(?:MINT|MT)|MINT|PRISTINE)? ?${GRADER_TOKEN}\\b`, 'g');

  const found = new Map<string, { grader: Grader; grade: number }>();
  for (const m of t.matchAll(gradeRe)) {
    // "BGS 8.5 strong, near BGS 9": the second is a comparison, not this slab
    if (/\b(NEAR|ALMOST|LIKE|CLOSE TO|EQUIVALENT|EQUALS?|=|VS\.?|NOT|NON|NO)\s*$/.test(t.slice(0, m.index!))) continue;
    const g = aspectGrader(m[1]!);
    const n = Number(m[2]!.replace(',', '.'));
    if (g && validGrade(g, n) && !negated.has(g)) found.set(`${g}:${n}`, { grader: g, grade: n });
  }
  if (found.size === 0) {
    for (const m of t.matchAll(reverseRe)) {
      const g = aspectGrader(m[2]!);
      const n = Number(m[1]!.replace(',', '.'));
      // avoid "4/102 PSA" style number collisions: the reverse form needs a quality word or to be at the end
      if (g && validGrade(g, n) && !negated.has(g)) found.set(`${g}:${n}`, { grader: g, grade: n });
    }
  }

  if (rawPhrase) {
    if (ungradedAspect) return result(null, null, null, 0.95, 'condition: ungraded');
    return result(null, null, null, found.size ? 0.8 : 0.9, `raw phrase: ${rawPhrase.source}`);
  }
  // "Charizard … no PSA" with no other slab named: raw
  if (negated.size && !found.size && !OTHER_GRADER.test(t) && !/\b(BECKETT|TAG|ACE)\b/.test(t)) return result(null, null, null, 0.9, 'raw phrase: not graded');
  if (ungradedAspect && found.size !== 1) return result(null, null, null, 0.95, 'condition: ungraded');

  if (found.size === 1) {
    const [{ grader, grade }] = [...found.values()] as [{ grader: Grader; grade: number }];
    let conf = 0.9;
    if (ag && ag !== grader) conf = 0.4; // item specifics disagree with title
    if (aspects.conditionId === '2750') conf = Math.min(0.97, conf + 0.05);
    if (ungradedAspect) conf = 0.6;
    return result(grader, grade, certNo, conf, 'title', label);
  }
  if (found.size > 1) {
    // "PSA 10 + PSA 9 lot", "BGS 9.5 (PSA 10 equivalent)" → ambiguous
    return result(null, null, certNo, 0.2, `multiple grades in title: ${[...found.keys()].join(', ')}`);
  }

  // Grader named but no usable grade ("PSA graded Charizard", "slabbed by CGC")
  const graderOnly = GRADER_ALIASES.find(([re]) => re.test(t));
  if (graderOnly || /\b(SLAB|SLABBED|GRADED)\b/.test(t) || OTHER_GRADER.test(t) || aspects.conditionId === '2750') {
    return result(graderOnly?.[1] ?? ag ?? null, null, certNo, 0.3, 'graded but grade unknown');
  }

  return result(null, null, null, 0.85, 'no grading in title');
}

/** Graded but grade unknown: the listing is not raw, yet has no grade key; callers should not treat it as raw. */
export const isUnknownGrade = (r: GradingResult) => r.grade == null
  && (r.grader != null || r.reason === 'graded but grade unknown' || r.reason.startsWith('multiple grades'));
