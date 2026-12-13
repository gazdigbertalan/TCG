import { describe, expect, it } from 'vitest';
import { parseScanText } from './scan.js';

describe('parseScanText', () => {
  it('modern card: name, number, set total and set code', () => {
    const r = parseScanText([
      'BASIC', 'Pikachu ex', 'HP200', 'Tera', 'Resolute Heart', 'If this Pokémon has full HP and would be Knocked Out',
      'Topaz Bolt 300', 'Discard 3 Energy from this Pokémon.', 'weakness resistance retreat', 'Illus. PLANETA Mochizuki',
      'G SVI EN 063/198', '©2023 Pokémon/Nintendo/Creatures/GAME FREAK',
    ]);
    expect(r).toMatchObject({ number: '63', setTotal: 198, setCode: 'SVI' });
    expect(r.names[0]).toBe('pikachu ex');
    expect(r.names).not.toContain('resolute heart, if this pokemon');
  });

  it('vintage card with HP after the name and OCR noise in the number', () => {
    const r = parseScanText(['Charizard 120 HP', 'Pokémon Power: Energy Burn', 'Fire Spin 100', 'Illus. Mitsuhiro Arita', 'O4/1O2 ★']);
    expect(r).toMatchObject({ number: '4', setTotal: 102 });
    expect(r.names[0]).toBe('charizard');
  });

  it('subset numbers keep their prefix and have no numeric total', () => {
    const r = parseScanText(['Umbreon VMAX', 'HP 310', 'TG23/TG30']);
    expect(r).toMatchObject({ number: 'tg23', setTotal: undefined });
    expect(r.names[0]).toBe('umbreon vmax');
  });

  it('stage line on its own and a trainer card', () => {
    expect(parseScanText(['STAGE 1', 'Evolves from Charmander', 'Charmeleon', 'HP 90', '027/165']).names[0]).toBe('charmeleon');
    const t = parseScanText(['TRAINER', 'SUPPORTER', "Boss's Orders", 'Switch in 1 of your opponent\'s Benched Pokémon', '172/189']);
    expect(t.names[0]).toBe("boss's orders");
    expect(t.number).toBe('172');
  });

  it('nothing readable', () => {
    expect(parseScanText(['', '###'])).toEqual({ names: [] });
  });
});

describe('OCR misreads of card furniture', () => {
  it('drops "basig" / "surrorter" and reorders "vmax mew vax"', () => {
    expect(parseScanText(['BASIG', 'Charizard ex', '158/128']).names).toEqual(['charizard ex']);
    expect(parseScanText(['surrorter']).names).toEqual([]);
    expect(parseScanText(['vmax mew vax']).names).toEqual(['mew vmax']);
    expect(parseScanText(['Basculin']).names).toEqual(['basculin']);
  });
});

describe('parseScanText HP and lines', () => {
  it('reads the HP in its usual spellings', () => {
    expect(parseScanText(['Salamence ex', 'HP320', 'Wide Blast']).hp).toBe(320);
    expect(parseScanText(['Pikachu', '60 HP']).hp).toBe(60);
    expect(parseScanText(['Pikachu', 'HP 6O']).hp).toBe(60);
    expect(parseScanText(['Pikachu', 'HP 65']).hp).toBeUndefined();
  });
  it('keeps the lines for move names', () => {
    expect(parseScanText(['Salamence ex', 'Wide Blast']).lines).toContain('wide blast');
  });
});

describe('parseScanText: HP glued on the name', () => {
  it('reads the name and the HP, and the ex the logo was misread as', () => {
    const p = parseScanText(['Iron Thornse230)', 'Future', 'Ability Initialization']);
    expect(p.names).toContain('iron thorns ex');
    expect(p.hp).toBe(230);
    const q = parseScanText(['Heat Rotom ex190', 'Rewarm']);
    expect(q.names).toContain('heat rotom ex');
    expect(q.hp).toBe(190);
  });
});
