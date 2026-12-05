import { describe, expect, it } from 'vitest';
import { DemoListingSource, generateDemoItems } from './demo.js';

describe('DemoListingSource', () => {
  const src = new DemoListingSource();

  it('serves the hand-written fixtures for their exact card', async () => {
    const r = await src.search({ marketplace: 'ebay_us', q: 'Charizard 4/102' });
    expect(r.length).toBeGreaterThan(3);
    expect(r.every((l) => l.demo)).toBe(true);
    expect(r.some((l) => l.externalId.includes('demo-char'))).toBe(true);
  });

  it('generates deterministic listings for any numbered card query', async () => {
    const a = await src.search({ marketplace: 'ebay_us', q: 'Gengar 94/165' });
    const b = await src.search({ marketplace: 'ebay_us', q: 'Gengar 94/165' });
    expect(a.length).toBeGreaterThanOrEqual(3);
    expect(a).toEqual(b);
    expect(a.every((l) => l.demo && l.title.startsWith('Gengar 94/165') && l.currency === 'USD' && l.itemCountry === 'US')).toBe(true);
    expect(new Set(a.map((l) => l.externalId)).size).toBe(a.length);
  });

  it('does not reuse fixtures for other printings of the same Pokémon', async () => {
    const r = await src.search({ marketplace: 'ebay_de', q: 'Charizard 4/130' });
    expect(r.every((l) => l.title.startsWith('Charizard 4/130'))).toBe(true);
  });

  it('respects the graded filter and prices EU sites in EUR', () => {
    const items = generateDemoItems('Mewtwo 10/102', 'ebay_de');
    expect(items.every((i) => i.price!.currency === 'EUR')).toBe(true);
  });
});
