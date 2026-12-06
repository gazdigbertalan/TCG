import { describe, expect, it } from 'vitest';
import { parsePrices } from './price-text.js';

const one = (t: string) => parsePrices(t).map((p) => [p.value, p.currency]);

describe('parsePrices', () => {
  it('reads Hungarian prices', () => {
    expect(one('Eladó Charizard ex 199/165, 25 000 Ft')).toEqual([[25000, 'HUF']]);
    expect(one('Ár: 25.000 Ft + posta')).toEqual([[25000, 'HUF']]);
    expect(one('25e ft-ért vihető')).toEqual([[25000, 'HUF']]);
    expect(one('25k huf')).toEqual([[25000, 'HUF']]);
    expect(one('12 ezer Ft')).toEqual([[12000, 'HUF']]);
    expect(one('8500ft')).toEqual([[8500, 'HUF']]);
  });

  it('reads euro, dollar and pound prices both ways round', () => {
    expect(one('Price 12,50 €')).toEqual([[12.5, 'EUR']]);
    expect(one('€12.50 shipped')).toEqual([[12.5, 'EUR']]);
    expect(one('only 40 eur')).toEqual([[40, 'EUR']]);
    expect(one('$1,200 PSA 10')).toEqual([[1200, 'USD']]);
    expect(one('£30 ono')).toEqual([[30, 'GBP']]);
    expect(one('150 zł')).toEqual([[150, 'PLN']]);
  });

  it('does not take card numbers or grades for prices', () => {
    expect(one('Charizard ex 199/165 PSA 10')).toEqual([]);
    expect(one('Umbreon VMAX 215/203')).toEqual([]);
  });

  it('keeps several prices in order', () => {
    expect(one('Pikachu 5000 Ft\nMewtwo 7 500 Ft')).toEqual([[5000, 'HUF'], [7500, 'HUF']]);
  });
});
