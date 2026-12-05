import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseEcbXml } from './ecb.js';

describe('parseEcbXml', () => {
  it('parses the daily file', () => {
    const fx = parseEcbXml(readFileSync(new URL('./fixtures/eurofxref-daily.xml', import.meta.url), 'utf8'));
    expect(fx.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(fx.rates.EUR).toBe(1);
    for (const c of ['USD', 'GBP', 'HUF', 'JPY']) expect(fx.rates[c]).toBeGreaterThan(0);
  });
  it('rejects garbage', () => {
    expect(() => parseEcbXml('<html>maintenance</html>')).toThrow();
  });
});
