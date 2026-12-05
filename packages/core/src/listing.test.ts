import { describe, expect, it } from 'vitest';
import { classifyListing } from './listing-filter.js';
import { extractNumbers, matchListing, type MatchCandidate } from './matcher.js';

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
});
