import { describe, expect, it } from 'vitest';
import { parseCardQuery } from './search-query.js';
import { normalizeName, normalizeNumber } from './text.js';
import { gradeKey, parseGradeKey } from './grade.js';

describe('parseCardQuery', () => {
  it.each([
    ['Pikachu', { name: 'pikachu' }],
    ['Charizard 4/102', { name: 'charizard', number: '4', setTotal: 102 }],
    ['pikachu 025/165', { name: 'pikachu', number: '25', setTotal: 165 }],
    ['Pikachu 58', { name: 'pikachu', number: '58' }],
    ['Umbreon VMAX TG23/TG30', { name: 'umbreon vmax', number: 'tg23' }],
    ['#25', { name: '', number: '25' }],
    ['Pokémon Center Lady', { name: 'pokemon center lady' }],
    ['Mew ex 151', { name: 'mew ex', number: '151' }],
  ])('%s', (input, expected) => {
    expect(parseCardQuery(input)).toEqual({ number: undefined, setTotal: undefined, ...expected });
  });
});

describe('text helpers', () => {
  it('normalizes names and numbers', () => {
    expect(normalizeName('  Pokémon   Trainer ')).toBe('pokemon trainer');
    expect(normalizeNumber('025')).toBe('25');
    expect(normalizeNumber('TG01')).toBe('tg1');
    expect(normalizeNumber('SWSH050')).toBe('swsh50');
  });
});

describe('grade keys', () => {
  it('round-trips', () => {
    expect(gradeKey('PSA', 10)).toBe('PSA:10');
    expect(gradeKey('BGS', 9.5)).toBe('BGS:9.5');
    expect(gradeKey(null, null)).toBe('raw');
    expect(parseGradeKey('BGS:9.5')).toEqual({ grader: 'BGS', grade: 9.5 });
    expect(parseGradeKey('raw')).toBeNull();
  });
});
