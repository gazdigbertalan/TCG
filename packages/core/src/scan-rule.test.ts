import { it, expect } from 'vitest';
import { parseScanText } from './scan';
it('ex from the rule box, illustrator', () => {
  const t = parseScanText(['STAGE2', 'Pidgeot', 'HP 280', 'Evolves from Pidgeotto', 'Ability Quick Search', 'Blustery Wind 120', 'Pokémon ex rule When your Pokémon ex is Knocked Out, your opponent takes 2 Prize cards.', 'Illus. takuyoo']);
  expect(t.names[0]).toBe('pidgeot ex');
  expect(t.illustrator).toBe('takuyoo');
});

it('Mega ex cards keep their Mega', () => {
  expect(parseScanText(['BASIC', 'Mega Rayquaza', 'HP 280', 'Ruler\'s Roar', 'Mega Evolution Pokémon ex rule', 'When your Mega Evolution Pokémon ex is Knocked Out, your opponent takes 3 Prize cards.']).names[0]).toBe('mega rayquaza ex');
  expect(parseScanText(['BASIC', 'Rayquaza', 'HP 280', 'When your Mega Evolution Pokémon ex is Knocked Out']).names[0]).toBe('mega rayquaza ex');
});

it('Mega ex rule text and "evolved form" lines are not read as the name', () => {
  const r = parseScanText([
    'Mega Charizard X ex', 'HP360', 'Mega Evolution ex rule',
    'When your Mega Evolution', 'Pokémon ex is Knocked Out, your opponent takes 3 Prize cards.',
    'The Mega-Evolved form of Charizard', 'Illus. danciao', 'PFL EN 125/094',
  ]);
  expect(r.names[0]).toBe('mega charizard x ex');
  expect(r.names.some((n) => /rule|evolved|form of/.test(n))).toBe(false);
  expect(r).toMatchObject({ number: '125', setTotal: 94 });
});

it('a Mega name merged into a longer OCR line is still found', () => {
  const r = parseScanText(['Stage 2 Evolves from Charmeleon Mega Charizard X ex HP360', 'Inferno X 90x', 'PFL EN 125/094']);
  expect(r.names[0]).toBe('mega charizard x ex');
  const e = parseScanText(['Evolves from Charmeleon Mega Charizard X', '125/094']);
  expect(e.names).toContain('mega charizard x');
});

it('"The Mega-Evolved form of Greninja" names a gold Mega card whose title is unreadable', () => {
  const r = parseScanText(['STAGE2', 'Evolves from Frogadier', 'The Mega-Evolved form of', 'Greninja', 'Mortal Shuriken', 'Ninja Spinner']);
  expect(r.names[0]).toBe('mega greninja ex');
  expect(parseScanText(['The Mega-Evolved form of Greninja']).names[0]).toBe('mega greninja ex');
});
