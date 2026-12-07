import { describe, expect, it } from 'vitest';
import { parseGrading } from './grading.js';

// [title, expected gradeKey | 'unknown']  — realistic eBay titles
const CASES: [string, string][] = [
  // ── plain graded ──
  ['1999 Pokemon Base Set Charizard 4/102 Holo Rare PSA 9 MINT', 'PSA:9'],
  ['Charizard 4/102 Base Set Unlimited PSA 8 NM-MT', 'PSA:8'],
  ['Pokemon Pikachu 025/165 151 PSA 10 GEM MINT', 'PSA:10'],
  ['PSA10 Umbreon VMAX TG23/TG30 Brilliant Stars Trainer Gallery', 'PSA:10'],
  ['Mew ex 205/165 Special Illustration Rare PSA GEM MT 10', 'PSA:10'],
  ['Pokemon Charizard ex 199/165 SIR 151 - PSA: 9', 'PSA:9'],
  ['2023 Pokemon 151 Mew ex #205 BGS 9.5 Gem Mint', 'BGS:9.5'],
  ['Beckett 9.5 Moonbreon Umbreon VMAX 215/203 Evolving Skies', 'BGS:9.5'],
  ['Charizard Base Set 4/102 BGS 10 BLACK LABEL', 'BGS:10'],
  ['Umbreon VMAX 215/203 CGC 10 PRISTINE Evolving Skies', 'CGC:10'],
  ['Pikachu Illustrator? no - Pikachu 58/102 CGC 8.5 NM/Mint+', 'CGC:8.5'],
  ['Lugia V Alt Art 186/195 Silver Tempest SGC 10', 'SGC:10'],
  ['Giratina V 186/196 Lost Origin TAG 10 Gem Mint', 'TAG:10'],
  ['Pokemon Rayquaza VMAX 218/203 PSA 7 NM', 'PSA:7'],
  ['Blastoise 2/102 Base Set Shadowless Holo PSA 6 EX-MT', 'PSA:6'],
  ['Mewtwo 10/102 1st Edition Base Set PSA 5', 'PSA:5'],
  ['Pokemon Charizard 4/102 PSA 1.5 FAIR', 'PSA:1.5'],
  ['Pikachu 025/165 Japanese 151 PSA 10 cert 12345678', 'PSA:10'],
  ['GEM MINT 10 PSA Pikachu Van Gogh SVP085', 'PSA:10'],
  ['Charizard 4/102 Base Set | PSA 9 | Holo', 'PSA:9'],
  ['Gengar VMAX 271/264 Fusion Strike Alt Art CGC 9.5 Mint+', 'CGC:9.5'],
  ['Pokemon Snorlax 11/64 Jungle 1st Edition Holo BGS 8.5', 'BGS:8.5'],

  // ── grading bait / raw ──
  ['Charizard 4/102 Base Set Holo PSA 10 READY!! Pack Fresh', 'raw'],
  ['Umbreon VMAX 215/203 Moonbreon - Potential PSA 10 - Mint', 'raw'],
  ['Pikachu 025/165 151 Reverse Holo NM Ungraded', 'raw'],
  ['Mew ex 205/165 SIR Raw Near Mint - perfect for PSA', 'raw'],
  ['Charizard ex 199/165 NOT GRADED mint condition', 'raw'],
  ['Lugia V Alt Art 186/195 PSA 10 Candidate', 'raw'],
  ['Pokemon Charizard Base 4/102 Like PSA 9 condition', 'raw'],
  ['Umbreon VMAX 215/203 Gem Mint? PSA 10?', 'raw'],
  ['Giratina V Alt Art 186/196 NM - Grade Ready', 'raw'],
  ['Pikachu 58/102 Base Set Near Mint', 'raw'],
  ['Charizard VMAX 020/189 Darkness Ablaze Rainbow Rare', 'raw'],
  ['Mewtwo GX 72/73 Shining Legends Holo LP', 'raw'],
  ['Pokemon Pikachu 025/165 Non-PSA Mint', 'raw'],
  ['Rayquaza VMAX 218/203 Alt Art - Would grade PSA 9', 'raw'],

  // ── graded but grade unknown / ambiguous ──
  ['PSA Graded Charizard Base Set 4/102', 'unknown'],
  ['Pokemon slabbed Charizard ex 199/165', 'unknown'],
  ['Lot of 2: Pikachu PSA 10 + Raichu PSA 9', 'unknown'],
];

describe('parseGrading – titles', () => {
  it.each(CASES)('%s → %s', (title, expected) => {
    const r = parseGrading(title);
    if (expected === 'unknown') {
      expect(r.grade).toBeNull();
      expect(r.confidence).toBeLessThan(0.5);
    } else {
      expect(r.gradeKey).toBe(expected);
      expect(r.confidence).toBeGreaterThanOrEqual(0.8);
    }
  });

  it('accuracy on the labelled set is 100%', () => {
    const wrong = CASES.filter(([title, exp]) => {
      const r = parseGrading(title);
      return exp === 'unknown' ? r.grade != null : r.gradeKey !== exp;
    });
    expect(wrong).toEqual([]);
  });

  it('extracts cert numbers and labels', () => {
    expect(parseGrading('Pikachu 025/165 PSA 10 cert 12345678').certNo).toBe('12345678');
    expect(parseGrading('Charizard Base Set 4/102 BGS 10 BLACK LABEL').label).toBe('black_label');
    expect(parseGrading('Umbreon VMAX CGC 10 PRISTINE').label).toBe('pristine');
  });

  it('does not confuse card numbers with grades', () => {
    // "4/102" must not become a grade, and "10/102" neither
    expect(parseGrading('Mewtwo 10/102 Base Set Holo').gradeKey).toBe('raw');
    expect(parseGrading('PSA 10/102 Mewtwo').gradeKey).toBe('raw');
  });

  it('rejects impossible grades', () => {
    expect(parseGrading('Charizard PSA 11').grade).toBeNull();
    expect(parseGrading('Charizard PSA 9.5').grade).toBeNull();
    expect(parseGrading('Charizard BGS 9.7').grade).toBeNull();
  });
});

describe('parseGrading – structured eBay data', () => {
  it('uses item specifics first', () => {
    const r = parseGrading('Charizard 4/102 Base Set Holo', { grader: 'Professional Sports Authenticator (PSA)', grade: '8' });
    expect(r).toMatchObject({ gradeKey: 'PSA:8', confidence: 0.99 });
  });

  it('maps Beckett / CGC names', () => {
    expect(parseGrading('x', { grader: 'Beckett Grading Services (BGS)', grade: '9.5' }).gradeKey).toBe('BGS:9.5');
    expect(parseGrading('x', { grader: 'Certified Guaranty Company (CGC)', grade: '10' }).gradeKey).toBe('CGC:10');
  });

  it('treats conditionId 4000 as ungraded even with bait in the title', () => {
    expect(parseGrading('Charizard PSA 10 quality', { conditionId: '4000' })).toMatchObject({ gradeKey: 'raw', confidence: 0.95 });
  });

  it('lowers confidence when title and item specifics disagree', () => {
    const r = parseGrading('Charizard 4/102 BGS 9', { grader: 'Professional Sports Authenticator (PSA)' });
    expect(r.gradeKey).toBe('BGS:9');
    expect(r.confidence).toBeLessThan(0.5);
  });

  it('flags empty slabs', () => {
    expect(parseGrading('PSA 10 Charizard EMPTY SLAB case only').grade).toBeNull();
  });
});

import { isUnknownGrade } from './grading.js';

describe('smaller graders: graded, never raw', () => {
  it.each([
    '1999 Pokémon Base BLASTOISE #2/102 Holo 💎 DSG 6 EX/NM',
    'UMBREON VMAX - 215/203 - Evolving Skies - PCA 9.5 MINT',
    'Pokemon Lugia V 186/195 Full Art Silver Storm 2022 Ita GRADE 9.5',
    'Pokemon Umbreon Vmax - 215/203 - Ethereal Evolutions - Aigrading 9.5 ITA 2021',
    '🔥 MGC 1 POOR CHARIZARD HOLO RARE / BASE SET 4/102🔥',
    'Mega Charizard X ex 125/094 CGA 9 - Pokemon Card',
  ])('%s', (title) => {
    const r = parseGrading(title);
    expect(r.gradeKey).toBe('raw');
    expect(isUnknownGrade(r)).toBe(true);
  });

  it('still reads grading bait as raw', () => {
    expect(isUnknownGrade(parseGrading('Charizard 4/102 Grade 9 candidate'))).toBe(false);
  });
});

describe('label words between grader and grade (audit 2026-12-06 17:48)', () => {
  it.each([
    ['Blastoise 1999 Base Set #2/102 - CGC NM 6.5 Half Swirl Fart Orb', 'CGC:6.5'],
    ['Blastoise (CGC EXCELLENT 5) - Holo Unlimited Pokemon Base Set 1999 #2/102 - [R]', 'CGC:5'],
    ['1999 Pokemon Blastoise Base Set Unlimited 2/102 Holo CGC EX/NM 6.5', 'CGC:6.5'],
    ['1999 PSA VG 3 - Pokemon Base Set 15/102 Venusaur Holo Card #63514B', 'PSA:3'],
    ['Charizard 004/130 Base Set 2 Holo PSA VG-EX 4', 'PSA:4'],
    ['Charizard Pokemon 2000 Base Set 2-4/130 Holo CGC Excellent+ 5.5!!', 'CGC:5.5'],
    ['2023 PSA NM 7 - Pokemon MEW 151 199/165 Charizard ex SIR Card #64431B', 'PSA:7'],
    ['Pokemon TCG Charizard Evolutions 11/108 Holo Rare 2016 CGC Blue Label 8.5 EN', 'CGC:8.5'],
    ['Pokémon Pikachu Scarlet & Violet 151 Promo Kosmos Reverse Holo BGS 9,5 025/165', 'BGS:9.5'],
    ['Charizard Holo Holo Base Set 4/102 CGC 6,5', 'CGC:6.5'],
    ['Pokemon Lugia Neo Genesis 1st Edition Holo 9/111 ENG BGS 8.5 Strong Near BGS 9', 'BGS:8.5'],
  ])('%s → %s', (title, key) => {
    expect(parseGrading(title).gradeKey).toBe(key);
  });

  it('a PSA "authenticated" slab is graded without a grade, even listed as ungraded', () => {
    const g = parseGrading('Charizard 004/130 Base Set 2 Holo PSA Authenticated and Certified NO GRADE POOR', { conditionId: '4000' });
    expect(isUnknownGrade(g)).toBe(true);
  });
});

describe('negated graders and the "Ungraded" tick (audit 18:32)', () => {
  it.each([
    ['Pokemon - Crystal Charizard 146/144 - Skyridge Holo - BGS 8.5 - No PSA', 'BGS:8.5'],
    ['Charizard V - 154/172 - Brilliant Stars - Ace 10 - Not PSA', 'ACE:10'],
    ['Pokemon Shining Gyarados DOUBLE HOLO ERROR PSA 9 Neo Revelation 65/64 / No BGS', 'PSA:9'],
    ['Pokemon - 2019 Hidden Fates - Charizard GX SV49 - CGC PERFECT 10 (10/10/10/10)', 'CGC:10'],
    ['Charizard 4/102 Holo not PSA', 'raw'],
  ])('%s → %s', (title, key) => {
    expect(parseGrading(title).gradeKey).toBe(key);
  });

  it('trusts a clear title grade over an "Ungraded" tick, less surely', () => {
    const r = parseGrading('Pokemon TCG Iono 269/193 Special Illustration Rare PSA 10 English', { conditionId: '4000' });
    expect(r.gradeKey).toBe('PSA:10');
    expect(r.confidence).toBeLessThan(0.95);
    expect(parseGrading('Charizard 4/102 Base Set Holo', { conditionId: '4000' }).reason).toBe('condition: ungraded');
  });
});
