import { describe, expect, it } from 'vitest';
import { embedImageUrl } from './visual-scan.js';

describe('embedImageUrl', () => {
  it('fetches the small TCGdex picture for embedding', () => {
    expect(embedImageUrl('https://assets.tcgdex.net/en/me/me04/122/high.webp')).toBe('https://assets.tcgdex.net/en/me/me04/122/low.webp');
  });
  it('leaves other pictures alone', () => {
    expect(embedImageUrl('https://images.pokemontcg.io/base1/4_hires.png')).toBe('https://images.pokemontcg.io/base1/4_hires.png');
  });
});
