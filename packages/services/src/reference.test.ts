import { describe, expect, it } from 'vitest';
import { askMedians } from './reference.js';

describe('askMedians', () => {
  it('names the listings the median was taken from', () => {
    const items = [10, 20, 30, 40].map((eur, i) => ({ id: `l${i}`, cardId: 'c', gradeKey: 'PSA:10', eur }));
    const ref = askMedians([...items, { id: 'x', cardId: 'c', gradeKey: 'PSA:10', eur: null }]).get('c|PSA:10');
    expect(ref?.value).toBe(25);
    expect(ref?.sampleSize).toBe(4);
    expect(ref?.sampleIds).toEqual(['l0', 'l1', 'l2', 'l3']);
  });
});
