import { describe, expect, it } from 'vitest';
import { convert, roundMoney } from './fx.js';

const rates = { EUR: 1, USD: 1.08, GBP: 0.834, HUF: 369.65 };
describe('convert', () => {
  it('converts via EUR', () => {
    expect(convert(100, 'EUR', 'HUF', rates)).toBeCloseTo(36965);
    expect(convert(108, 'USD', 'EUR', rates)).toBeCloseTo(100);
    expect(roundMoney(convert(100, 'GBP', 'HUF', rates)!, 'HUF')).toBe(44323);
    expect(convert(5, 'USD', 'USD', {})).toBe(5);
    expect(convert(5, 'XYZ', 'EUR', rates)).toBeNull();
  });
});
