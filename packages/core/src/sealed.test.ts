import { describe, expect, it } from 'vitest';
import { classifySealed, matchSealed, sealedKindsForSet, type SealedCandidate } from './sealed.js';

describe('sealedKindsForSet', () => {
  it('main sets have booster boxes, special sets do not', () => {
    expect(sealedKindsForSet('sv08')).toEqual(['booster_box', 'etb', 'booster_bundle', 'booster_pack']);
    expect(sealedKindsForSet('sv08.5')).toEqual(['etb', 'booster_bundle', 'booster_pack']);
    expect(sealedKindsForSet('sm12')).toEqual(['booster_box', 'etb', 'booster_pack']);
    expect(sealedKindsForSet('swsh12.5')).toEqual(['etb', 'booster_bundle', 'booster_pack']);
    expect(sealedKindsForSet('cel25')).toEqual(['etb', 'booster_bundle', 'booster_pack']);
  });

  it('sub-sets, promos and energy have no products', () => {
    for (const c of ['svp', 'sve', 'swsh12tg', 'swsh12.5gg', 'swsh4.5sv', 'cel25cc', 'mfb', 'base1', '30th-c']) expect(sealedKindsForSet(c)).toEqual([]);
  });
});

describe('classifySealed', () => {
  const kind = (t: string) => classifySealed(t).kind;
  const ex = (t: string) => classifySealed(t).exclusion;

  it('reads the kind', () => {
    expect(kind('Pokemon Prismatic Evolutions Elite Trainer Box ETB Factory Sealed')).toBe('etb');
    expect(kind('Pokémon TCG Surging Sparks Booster Box 36 Packs NEW SEALED')).toBe('booster_box');
    expect(kind('Pokemon Surging Sparks Booster Bundle 6x Booster Packs Sealed')).toBe('booster_bundle');
    expect(kind('Pokemon 151 Booster Pack Sealed English')).toBe('booster_pack');
  });

  it('keeps ordinary listings', () => {
    expect(ex('Pokemon Surging Sparks Booster Bundle 6x Booster Packs Sealed')).toBeNull();
    expect(ex('Pokémon TCG Surging Sparks Booster Box 36 Packs NEW SEALED')).toBeNull();
    expect(ex('Pokemon 151 Elite Trainer Box ETB - Brand New Factory Sealed')).toBeNull();
  });

  it('drops decoys, lots, cases and other products', () => {
    expect(ex('Pokemon 151 Elite Trainer Box EMPTY no cards')).toBe('decoy');
    expect(ex('Prismatic Evolutions ETB Box Only + Dividers')).toBe('decoy');
    expect(ex('2x Pokemon Surging Sparks Elite Trainer Box Sealed')).toBe('lot');
    expect(ex('Pokemon 151 Booster Pack x3 Sealed')).toBe('lot');
    expect(ex('10 Pokemon 151 Booster Packs Sealed')).toBe('lot');
    expect(ex('Pokemon Evolving Skies Booster Box Case 6 Boxes Sealed')).toBe('case');
    expect(ex('Pokemon 151 Mini Tin Sealed 2 Booster Packs')).toBe('other_product');
    expect(ex('Prismatic Evolutions Pokemon Center Elite Trainer Box PC ETB')).toBe('variant');
    expect(ex('Pokemon Paldean Fates Weighed Booster Pack')).toBe('decoy');
  });

  it('knows the language', () => {
    expect(classifySealed('Pokemon Terastal Festival Booster Box Japanese Sealed').language).toBe('ja');
  });
});

describe('matchSealed', () => {
  const products: SealedCandidate[] = [
    { id: 'sv-etb', kind: 'etb', setName: 'Scarlet & Violet', seriesBase: true },
    { id: 'pre-etb', kind: 'etb', setName: 'Prismatic Evolutions' },
    { id: 'ssp-etb', kind: 'etb', setName: 'Surging Sparks' },
    { id: 'scr-etb', kind: 'etb', setName: 'Stellar Crown' },
    { id: '151-etb', kind: 'etb', setName: '151' },
    { id: '151-pack', kind: 'booster_pack', setName: '151' },
    { id: 'cel-etb', kind: 'etb', setName: 'Celebrations' },
    { id: 'c30-etb', kind: 'etb', setName: '30th Celebration' },
  ];
  const id = (t: string, k: SealedCandidate['kind'] = 'etb') => matchSealed(t, k, products).candidate?.id ?? null;

  it('finds the set, preferring a specific set over the series name', () => {
    expect(id('Pokemon Scarlet & Violet Prismatic Evolutions Elite Trainer Box')).toBe('pre-etb');
    expect(id('Pokemon Scarlet and Violet Base Set Elite Trainer Box')).toBe('sv-etb');
    expect(id('Pokemon 151 Elite Trainer Box ETB')).toBe('151-etb');
    expect(id('Pokemon 151 Booster Pack', 'booster_pack')).toBe('151-pack');
    expect(id('Pokémon 30th Celebration ETB Sealed')).toBe('c30-etb');
    expect(id('Pokemon Celebrations Elite Trainer Box 25th')).toBe('cel-etb');
  });

  it('refuses two sets in one title and unknown sets', () => {
    expect(id('Surging Sparks + Stellar Crown Elite Trainer Box bundle')).toBeNull();
    expect(id('Pokemon Elite Trainer Box sealed')).toBeNull();
  });
});
