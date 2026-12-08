import { describe, expect, it } from 'vitest';
import { median, rateDeal } from './deal.js';
import { landedCost } from './landed.js';

// 1 EUR = 1.10 USD = 0.85 GBP = 400 HUF
const rates = { EUR: 1, USD: 1.1, GBP: 0.85, HUF: 400 };

describe('landedCost', () => {
  it('EU seller: no import charges', () => {
    const l = landedCost({ price: 100, shipping: 5, currency: 'EUR', itemCountry: 'DE', deliveryCountry: 'HU' }, 'EUR', rates)!;
    expect(l.regime).toBe('eu');
    expect(l.vat).toBe(0);
    expect(l.total).toBe(105);
  });

  it('US seller under €150: eBay collects 27% VAT on item + shipping', () => {
    const l = landedCost({ price: 110, shipping: 22, currency: 'USD', itemCountry: 'US', deliveryCountry: 'HU' }, 'EUR', rates)!;
    expect(l.regime).toBe('ioss');
    // 100 + 20 EUR, VAT 32.40
    expect(l.vat).toBe(32.4);
    expect(l.fees).toBe(0);
    expect(l.total).toBe(152.4);
  });

  it('UK seller over €150: VAT + clearance fee, shown in HUF', () => {
    const l = landedCost({ price: 170, shipping: 8.5, currency: 'GBP', itemCountry: 'GB', deliveryCountry: 'HU' }, 'HUF', rates)!;
    expect(l.regime).toBe('import');
    // 200 + 10 EUR → VAT 56.70, fee 10 → 276.70 EUR
    expect(l.total).toBe(110680);
    expect(l.vat).toBe(22680);
    expect(l.fees).toBe(4000);
  });

  it('uses the VAT rate of the delivery country', () => {
    const l = landedCost({ price: 110, shipping: 0, currency: 'USD', itemCountry: 'US', deliveryCountry: 'DE' }, 'EUR', rates)!;
    expect(l.vatRate).toBe(19);
    expect(l.total).toBe(119);
  });

  it('falls back to the marketplace country and flags unknown shipping', () => {
    const l = landedCost({ price: 55, shipping: null, currency: 'USD', itemCountry: null, marketplace: 'ebay_us', deliveryCountry: 'HU' }, 'EUR', rates)!;
    expect(l.fromCountry).toBe('US');
    expect(l.shippingKnown).toBe(false);
    expect(l.total).toBe(63.5);
  });

  it('no estimate outside the EU or without a rate', () => {
    expect(landedCost({ price: 10, shipping: 1, currency: 'USD', itemCountry: 'US', deliveryCountry: 'CH' }, 'EUR', rates)!.regime).toBe('unknown');
    expect(landedCost({ price: 10, shipping: 1, currency: 'JPY', itemCountry: 'JP', deliveryCountry: 'HU' }, 'EUR', rates)).toBeNull();
  });
});

describe('rateDeal', () => {
  it('labels by difference to market', () => {
    expect(rateDeal(77, 100)).toEqual({ diffPct: -23, label: 'underpriced' });
    expect(rateDeal(85, 100)!.label).toBe('underpriced');
    expect(rateDeal(110, 100)).toEqual({ diffPct: 10, label: 'fair' });
    expect(rateDeal(130, 100)!.label).toBe('overpriced');
    expect(rateDeal(10, 0)).toBeNull();
  });

  it('median', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

import { rawCondition } from './deal.js';
describe('rawCondition', () => {
  it('spots worn copies', () => {
    expect(rawCondition('Charizard 4/102 Base Set Holo Played')).toBe('worn');
    expect(rawCondition('Gengar 94/165 Lightly Played LP')).toBe('worn');
    expect(rawCondition('Pikachu 58/102 HP creased')).toBe('worn');
    expect(rawCondition('Charizard 4/102 Near Mint NM')).toBe('nm');
    expect(rawCondition('Pikachu 025/165 NM/M Pack Fresh')).toBe('nm');
    expect(rawCondition('Umbreon VMAX 215/203 Alt Art')).toBeNull();
  });
});

describe('home currency and plain money', () => {
  it('maps a country to its currency, euro by default', async () => {
    const { currencyForCountry, formatPlain } = await import('./fx.js');
    expect(currencyForCountry('HU')).toBe('HUF');
    expect(currencyForCountry('pl')).toBe('PLN');
    expect(currencyForCountry('DE')).toBe('EUR');
    expect(currencyForCountry('BG')).toBe('EUR'); // euro since 2026
    expect(currencyForCountry(null)).toBe('EUR');
    expect(formatPlain(125000, 'HUF', 'hu').replace(/\s/g, ' ')).toBe('125 000 Ft');
    expect(formatPlain(12.5, 'EUR')).toBe('€12.50');
    expect(formatPlain(12.5, 'PLN', 'pl').replace(/\s/g, ' ')).toBe('12,50 zł');
  });
});

import { printingGroup, slabGroup, titlePrinting } from './deal.js';
describe('titlePrinting', () => {
  it('finds reverse holos and special printings', () => {
    expect(titlePrinting('Eevee 074/131 Reverse Holo Prismatic Evolutions NM')).toBe('reverse');
    expect(titlePrinting('Eevee 074/131 Master Ball Pattern Prismatic Evolutions')).toBe('special');
    expect(titlePrinting('Eevee 074/131 Poke Ball Reverse Holo')).toBe('special');
    expect(titlePrinting('Pikachu 025/165 Pokemon 151 stamped promo')).toBe('special');
    expect(titlePrinting('Eevee 133/165 Pokemon 151 Near Mint')).toBeNull();
  });
  it('groups listings by printing', () => {
    expect(printingGroup('1999 Pokemon Base Set 1st Edition Charizard 4/102 PSA 9')).toBe('1st-edition');
    expect(printingGroup('Charizard 4/102 Shadowless Holo PSA 8')).toBe('shadowless');
    expect(printingGroup('Glurak 4/102 1. Edition Base Set PSA 8')).toBe('1st-edition');
    expect(printingGroup('Charizard 4/102 Base Set 4th Print 1999-2000 PSA 9')).toBe('4th-print');
    expect(printingGroup('Charizard 4/102 Base Set Unlimited PSA 9')).toBe('');
    expect(printingGroup('Eevee 074/131 Master Ball Prismatic PSA 10')).toBe('master-ball');
    expect(printingGroup('Eevee 074/131 Pokeball Pattern')).toBe('poke-ball');
    expect(printingGroup('Pikachu 025/165 reverse holo')).toBe('reverse');
  });
  it('tells slab labels and PSA qualifiers apart', () => {
    expect(slabGroup('Charizard VMAX BGS 10 Black Label')).toBe('black-label');
    expect(slabGroup('Umbreon CGC Pristine 10')).toBe('pristine');
    expect(slabGroup('Charizard 4/102 PSA 9 (OC) Base Set')).toBe('qualified');
    expect(slabGroup('Charizard 4/102 PSA 9 OC')).toBe('qualified');
    expect(slabGroup('Charizard 4/102 PSA 9 Mint')).toBe('');
    expect(slabGroup('Charizard PSA 10 GEM MINT')).toBe('');
  });
  it('does not take the trainer card "Master Ball" for a printing', () => {
    expect(titlePrinting('Master Ball 153/165 Pokemon 151 NM', 'Master Ball')).toBeNull();
  });
});

describe('printing groups from the 2026-12-06 grouping audit', () => {
  it.each([
    ['Pokemon 2000 Lugia Holo 1st #9 Neo Genesis Psa 1 Pr', '1st-edition'],
    ['2025 Pokemon Pikachu 025/165 Holo Rare Holiday Calendar Promo PSA 10 GEM MINT', 'holiday'],
    ['Pokemon TCG: 2023 Pikachu Pokemon Together 025/165 Regular PSA 10', 'stamped'],
    ['Fire Energy (#11 Charizard Stamped) Promo Battle Academy', 'stamped'],
    ['Eevee (Pokemon Day 2025) (Reverse Cosmos Holo) 074/131 Promo', 'stamped'],
    ['2024 POKEMON MEW EN 151 5-PACK MINI TINS 025/165 PIKACHU *HOLO SWIRL* PSA 10', 'cosmos'],
    ['Pikachu 025/165 Pokemon Card 151 Costco Exclusive', 'cosmos'],
    ['Charizard 4/102 Base Set Holo 1999', ''],
  ])('%s → %s', (title, group) => {
    expect(printingGroup(title)).toBe(group);
  });
});

describe('printing groups (audit 2026-12-06 17:48)', () => {
  it.each([
    ['Blastoise shadowless Faded 2/102 Holo - Insufficient INK error', 'shadowless · error'],
    ['1999 Pokemon Base Set Venusaur Additional Ink Holo Rare #15 CGC 8', 'error'],
    ['Pokémon Pikachu Scarlet & Violet 151 Promo Kosmos Reverse Holo BGS 9,5 025/165', 'cosmos'],
    ['Eevee ex #075/131 Ultra Rare · Prismatic Evolutions Stamp · Surprise Box 2025', 'stamped'],
    ['EEVEE #075 SURPRISE BOX EXCLUSIVE PROMO 2025 PRISMATIC PSA 9 (97)', 'stamped'],
  ])('%s → %s', (title, group) => {
    expect(printingGroup(title)).toBe(group);
  });
});

describe('printing groups (audit 18:32)', () => {
  it.each([
    ['Blaine’s Charizard 2/132 Holo ENG Unlimited BGS 9 NO ERROR', ''],
    ['Pokemon Shining Gyarados Neo Revelation 65/64 BGS No Shadowless Goldstar', ''],
    ['Blastoise No Stage Error 2/102 Base Set Holo', 'error'],
    ['Pikachu 58/102 Shadowless Base Set Red Cheeks Pokemon English', 'red-cheeks'],
    ['Pokemon Charizard Skyridge Crystal Holo Promo Box Topper #9 PSA 10', 'jumbo'],
  ])('%s → %s', (title, group) => {
    expect(printingGroup(title)).toBe(group);
  });
});
