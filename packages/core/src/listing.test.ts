import { describe, expect, it } from 'vitest';
import { classifyListing } from './listing-filter.js';
import { extractNumbers, matchListing, titleSetNames, type MatchCandidate } from './matcher.js';

describe('classifyListing', () => {
  it.each([
    ['Charizard 4/102 Base Set PSA 9', null],
    ['Pikachu 025/165 151 Reverse Holo NM', null],
    ['Pokemon card lot of 50 Holo Rare included', 'lot'],
    ['Pokemon 151 Booster Pack Sealed English', 'sealed'],
    ['Scarlet Violet 151 Elite Trainer Box ETB', 'sealed'],
    ['Charizard Base Set 4/102 PROXY custom art', 'fake'],
    ['Charizard Gold Metal Card', 'fake'],
    ['Pokemon 151 You Pick Your Card Holo Reverse', 'pick_your_card'],
    ['PSA 10 Charizard EMPTY SLAB', 'empty_slab'],
    ['Pokemon TCG Live Code Card 151', 'digital'],
    ['Ultra Pro Sleeves Pikachu 65ct', 'accessory'],
    ['Charizard ex 199/165 SIR + 3 bonus cards bundle', 'lot'],
  ])('%s → %s', (title, exclusion) => {
    expect(classifyListing(title).exclusion).toBe(exclusion);
  });

  it('detects language', () => {
    expect(classifyListing('Pikachu 025/165 Japanese 151 PSA 10').language).toBe('ja');
    expect(classifyListing('Glurak 4/102 Base Set Deutsch').language).toBe('de');
    expect(classifyListing('Mew ex Korean 151').language).toBe('ko');
    expect(classifyListing('Charizard 4/102 English Japanese-art promo').language).toBe('en');
    expect(classifyListing('Charizard 4/102').language).toBe('en');
  });
});

describe('extractNumbers', () => {
  it('finds slash and hash numbers', () => {
    expect(extractNumbers('Charizard 4/102 Base').pairs).toEqual([{ number: '4', total: 102 }]);
    expect(extractNumbers('Pikachu 025/165').pairs).toEqual([{ number: '25', total: 165 }]);
    expect(extractNumbers('Umbreon VMAX TG23/TG30').pairs).toEqual([{ number: 'tg23', total: null }]);
    expect(extractNumbers('Pikachu #58 Base').hashed).toContain('58');
    expect(extractNumbers('Pikachu Van Gogh SVP085').hashed).toContain('svp85');
  });
});

const C = (id: string, name: string, num: string, setName: string, total: number | null): MatchCandidate =>
  ({ id, name, numberNormalized: num, setName, setOfficialCount: total });

const charizards = [
  C('base1-4', 'Charizard', '4', 'Base Set', 102),
  C('base2-4', 'Charizard', '4', 'Base Set 2', 130),
  C('cg-4', 'Charizard δ', '4', 'Crystal Guardians', 100),
  C('dark-4', 'Dark Charizard', '4', 'Team Rocket', 82),
  C('mew-6', 'Charizard ex', '6', '151', 165),
  C('mew-199', 'Charizard ex', '199', '151', 165),
];

describe('matchListing', () => {
  it('matches by number + set size', () => {
    const r = matchListing('1999 Pokemon Base Set Charizard 4/102 Holo PSA 9', charizards);
    expect(r.candidate?.id).toBe('base1-4');
    expect(r.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('uses the set size to separate reprints', () => {
    expect(matchListing('Charizard 4/130 Base Set 2 Holo', charizards).candidate?.id).toBe('base2-4');
  });

  it('matches secret rares (number above set size)', () => {
    const r = matchListing('Charizard ex 199/165 SIR Pokemon 151 PSA 10', charizards);
    expect(r.candidate?.id).toBe('mew-199');
    expect(r.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('is unsure without a number', () => {
    const r = matchListing('Charizard Holo PSA 8 vintage', charizards);
    expect(r.confidence).toBeLessThanOrEqual(0.5);
  });

  it('rejects a listing for a different card number', () => {
    const r = matchListing('Charizard 11/108 Evolutions Holo', [charizards[0]!]);
    expect(r.confidence).toBeLessThan(0.5);
  });

  it('does not match when the name is missing', () => {
    expect(matchListing('Blastoise 2/102 Base Set', charizards).candidate).toBeNull();
  });

  it('puts Classic Collection reprints on the reprint card, never on the original', () => {
    const withReprints = [
      ...charizards,
      C('cel25cc-CC002', 'Charizard', 'cc2', 'Celebrations Classic Collection', 25),
      C('30th-c-001', 'Charizard', '1', '30th Classic Collection', 30),
    ];
    for (const t of [
      'Pokemon Charizard Celebrations Classic Coll.-Base Set Holo #4 PSA 9',
      'PSA 9 Charizard 4/102 Pokemon Celebrations Classic Collection Holo',
      'Charizard 4/102 Base Set Celebrations 25th Anniversary PSA 10',
    ]) {
      const r = matchListing(t, withReprints);
      expect(r.candidate?.id).toBe('cel25cc-CC002');
      expect(r.confidence).toBeGreaterThanOrEqual(0.85);
    }
    expect(matchListing('Charizard 4/102 30th Classic Collection PSA 10', withReprints).candidate?.id).toBe('30th-c-001');
    // the original stays the original
    expect(matchListing('1999 Pokemon Base Set Charizard 4/102 Holo PSA 9', withReprints).candidate?.id).toBe('base1-4');
    // the catalog may lack the reprint: then no match rather than the original
    expect(matchListing('PSA 9 Charizard 4/102 Celebrations Classic Collection', charizards).candidate?.id).not.toBe('base1-4');
  });
});

describe('live eBay title formats (measurement 2026-12)', () => {
  const live: MatchCandidate[] = [
    { id: 'cc-1', name: 'Charizard', numberNormalized: '1', setName: '30th Classic Collection', setOfficialCount: 30 },
    { id: 'pbl-114', name: 'Mega Zeraora ex', numberNormalized: '114', setName: 'Pitch Black', setOfficialCount: 84, ptcgoCode: 'PBL' },
    { id: 'dr-114', name: 'Eevee', numberNormalized: '114', setName: 'Delta Reign', setOfficialCount: 103 },
    { id: 'dr-137', name: 'Mega Golurk ex', numberNormalized: '137', setName: 'Delta Reign', setOfficialCount: 103 },
  ];

  it('reads numbers in brackets, before dashes and next to emoji', () => {
    expect(matchListing('Mega Zeraora ex Holofoil [PBL - 114/084]NM', live).candidate?.id).toBe('pbl-114');
    expect(matchListing('Pokemon- Eevee - 114/103- Delta Reign Illustration Rare', live).confidence).toBeGreaterThanOrEqual(0.85);
    expect(matchListing('Mega Golurk ex 137/103🔥SIR🔥Delta Reign Pokemon Holo ENG', live).confidence).toBeGreaterThanOrEqual(0.85);
  });

  it('does not take "Charizard V" for the card "Charizard"', () => {
    const r = matchListing('Charizard V 001/030 MINT/NM Pokemon Cards Deck Promo 2', live);
    expect(r.confidence).toBeLessThan(0.85);
  });

  it('knows language names as German/French/Italian sellers write them', () => {
    expect(classifyListing('Charizard V 001/030 s0 Rayquaza Special Deck MINT HOLO/JAPANISCH').language).toBe('ja');
    expect(classifyListing('Pikachu carte Pokémon japonais').language).toBe('ja');
    expect(classifyListing('Sylveon ex 153/128 Full Art Englisch').language).toBe('en');
    expect(classifyListing('Mew ex 151/128 carta italiana inglese').language).toBe('en');
  });
});

describe('titles that name another set', () => {
  const gengar: MatchCandidate[] = [{ id: '30c-154', name: 'Gengar ex', numberNormalized: '154', setName: '30th Celebration', setOfficialCount: 128 }];
  const setNames = titleSetNames(['30th Celebration', 'Temporal Forces', 'Celebrations', 'Mega Evolution', 'Scarlet & Violet', '151', 'Pitch Black']);

  it('skips series names and number-only names', () => {
    expect(setNames).toEqual(['30th celebration', 'temporal forces', 'celebrations', 'pitch black']);
  });

  it('distrusts a title that names another set', () => {
    expect(matchListing('Pokémon TCG Gengar ex 154/128 Temporal Forces Ultra Rare Full Art Holo EN HP280', gengar, { setNames }).confidence).toBeLessThan(0.85);
  });

  it('still matches its own set, and the era name alone', () => {
    expect(matchListing('Gengar ex 154/128 Special Illustration Rare 30th Celebration', gengar, { setNames }).confidence).toBeGreaterThanOrEqual(0.85);
    expect(matchListing('Gengar ex 154/128 SIR Mega Evolution 30th Celebration TAG 10', gengar, { setNames }).confidence).toBeGreaterThanOrEqual(0.85);
    expect(matchListing('Gengar ex 154/128 SIR Mega Evolution Card', gengar, { setNames }).confidence).toBeGreaterThanOrEqual(0.85);
  });
});
