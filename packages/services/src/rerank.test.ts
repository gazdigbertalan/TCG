import { describe, expect, it } from 'vitest';
import { rerankOrder, textStrength } from './rerank.js';

describe('rerankOrder', () => {
  const ev = (o: Record<string, { numberMatch: boolean; totalMatch?: boolean; nameScore?: number }>) => new Map(Object.entries(o));
  it('keeps the picture order when the text does not point anywhere', () => {
    expect(rerankOrder(['a', 'b', 'c'], ev({}), false)).toEqual(['a', 'b', 'c']);
  });
  it('moves up the guess whose name was read clearly ("Sylveon ex", not "Sylveon VMAX")', () => {
    expect(rerankOrder(['vmax', 'ex', 'c'], ev({ vmax: { numberMatch: false, nameScore: 0.6 }, ex: { numberMatch: false, nameScore: 1 } }), false)).toEqual(['ex', 'vmax', 'c']);
  });
  it('prefers a read number with its set size over a name alone', () => {
    const e = ev({ a: { numberMatch: false, nameScore: 0.9 }, b: { numberMatch: true, totalMatch: true, nameScore: 0.9 } });
    expect(rerankOrder(['a', 'b'], e, true)).toEqual(['b', 'a']);
  });
  it('does not trust a number whose read set size is another set\'s', () => {
    expect(textStrength({ numberMatch: true, totalMatch: false, nameScore: 0.5 }, true)).toBe(0);
  });
  it('leaves the first guess when it fits the text as well as any', () => {
    const e = ev({ a: { numberMatch: false, nameScore: 1 }, b: { numberMatch: false, nameScore: 1 } });
    expect(rerankOrder(['a', 'b'], e, false)).toEqual(['a', 'b']);
  });
});
