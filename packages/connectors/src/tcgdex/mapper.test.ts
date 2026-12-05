import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mapCard, mapSet, mapSetCards, type TcgdexCard, type TcgdexSet } from './mapper.js';

const fixture = <T>(name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')) as T;

describe('TCGdex mapper', () => {
  it('maps a set and its cards', () => {
    const raw = fixture<TcgdexSet>('set-sv03.5.json');
    const set = mapSet(raw);
    expect(set).toMatchObject({ sourceId: 'sv03.5', name: '151', series: 'Scarlet & Violet', ptcgoCode: 'MEW', officialCount: 165, releaseDate: '2023-09-22', digitalOnly: false });
    expect(mapSet({ ...raw, serie: { id: 'tcgp', name: 'Pokémon TCG Pocket' } }).digitalOnly).toBe(true);
    const cards = mapSetCards(raw);
    expect(cards.length).toBe(raw.cards!.length);
    expect(cards[0]).toMatchObject({ sourceId: 'sv03.5-001', setSourceId: 'sv03.5', number: '001', name: 'Bulbasaur' });
    expect(cards[0]!.imageUrl).toMatch(/\/high\.webp$/);
  });

  it('maps a modern card with normal + reverse prices', () => {
    const c = mapCard(fixture<TcgdexCard>('card-sv03.5-025.json'));
    expect(c).toMatchObject({ name: 'Pikachu', number: '025', rarity: 'Common', setSourceId: 'sv03.5' });
    expect(c.externalIds).toMatchObject({ tcgdex: 'sv03.5-025' });
    expect(c.externalIds.cardmarket).toBeTypeOf('number');
    const variants = new Set(c.prices.map((p) => p.variant));
    expect(variants.has('normal')).toBe(true);
    expect(variants.has('reverse')).toBe(true);
    for (const p of c.prices) {
      expect(p.value).toBeGreaterThan(0);
      expect(p.asOfDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(['EUR', 'USD']).toContain(p.currency);
    }
  });

  it('maps a vintage card', () => {
    const c = mapCard(fixture<TcgdexCard>('card-base1-58.json'));
    expect(c).toMatchObject({ name: 'Pikachu', number: '58', setSourceId: 'base1' });
    expect(c.prices.some((p) => p.source === 'cardmarket')).toBe(true);
  });
});
