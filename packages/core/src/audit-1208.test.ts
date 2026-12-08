import { describe, it, expect } from 'vitest';
import { classifyListing } from './listing-filter';
import { printingGroup } from './deal';
describe('grouping audit 2026-12-08 06:54', () => {
  it('filters', () => {
    expect(classifyListing('Pokémon NON TCG Charizard ex 199/165 SV 151 Holo SIR').exclusion).toBe('fake');
    expect(classifyListing('Pokemon Karte Peru Base Set Venusaur').exclusion).toBe('fake');
    expect(classifyListing('Sammlerkarte Shining Charizard 1. Edition 107/105 Silber Metallfolie').exclusion).toBe('fake');
    expect(classifyListing('Umbreon Evo Prismatic Ex 161/131 - Christmas MysteryPack - Info').exclusion).toBe('lot');
    expect(classifyListing('Charizard Secret Wonders Holo And Reverse Holo(both Cards)').exclusion).toBe('lot');
  });
  it('printing', () => {
    expect(printingGroup('Lugia Neo Genesis Rare Bug Snow Flake Holo Quirk PSA 1', 'Lugia')).toBe('');
    expect(printingGroup('Charmeleon Legendary Collection 37/110 Regular Uncommon', 'Charmeleon')).toBe('');
    expect(printingGroup('Pikachu (Holiday Calendar) 025/165 Holo', 'Pikachu')).toBe('holiday');
    expect(printingGroup('PIKACHU 025/165 COSMOS HOLO HOLIDAY CALENDER SNOWFLAKE NM', 'Pikachu')).toBe('holiday');
    expect(printingGroup('Pikachu 025/165 Pokemon Together 151 Stamped Black Star Promo', 'Pikachu')).toBe('stamped');
    expect(printingGroup('Pokemon TCG Charizard Legendary Collection 3/110 Deck Exclusives Regular 2002 HP', 'Charizard')).toBe('non-holo');
    expect(printingGroup('Charizard 3/110 Legendary Collection Holo PSA 9', 'Charizard')).toBe('');
    expect(printingGroup('Pokemon Lugia Neo Genesis Holo 1. first Edition BGS CGC PSA 9 Swirl', 'Lugia')).toBe('1st-edition');
  });
});
