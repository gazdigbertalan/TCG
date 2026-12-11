import { describe, expect, it } from 'vitest';
import { decodeEmbeddings, encodeEmbeddings } from './embedding-file.js';

describe('embedding file', () => {
  it('round-trips keys and unit vectors (int16 precision)', () => {
    const v = Array.from({ length: 512 }, (_, i) => Math.sin(i + 1));
    const n = Math.hypot(...v);
    const rows = [{ key: 'tcgdex:sv03.5-151', v: v.map((x) => x / n) }, { key: 'tcgdex:base1-4', v: v.map((x) => -x / n) }];
    const out = decodeEmbeddings(encodeEmbeddings('Xenova/clip-vit-base-patch16', rows));
    expect(out.model).toBe('Xenova/clip-vit-base-patch16');
    expect(out.rows.map((r) => r.key)).toEqual(['tcgdex:sv03.5-151', 'tcgdex:base1-4']);
    const dot = out.rows[0]!.v.reduce((s, x, i) => s + x * rows[0]!.v[i]!, 0);
    expect(dot).toBeGreaterThan(0.99999);
  });

  it('refuses other files', () => {
    expect(() => decodeEmbeddings(Buffer.from('nope'))).toThrow();
  });
});
