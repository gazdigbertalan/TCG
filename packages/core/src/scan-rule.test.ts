import { it, expect } from 'vitest';
import { parseScanText } from './scan';
it('ex from the rule box, illustrator', () => {
  const t = parseScanText(['STAGE2', 'Pidgeot', 'HP 280', 'Evolves from Pidgeotto', 'Ability Quick Search', 'Blustery Wind 120', 'Pokémon ex rule When your Pokémon ex is Knocked Out, your opponent takes 2 Prize cards.', 'Illus. takuyoo']);
  expect(t.names[0]).toBe('pidgeot ex');
  expect(t.illustrator).toBe('takuyoo');
});
