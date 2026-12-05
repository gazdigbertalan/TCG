import { describe, expect, it, vi } from 'vitest';
import { DemoListingSource } from './demo.js';
import { mapItemSummary } from './mapper.js';
import { EbayListingSource } from './source.js';

describe('mapItemSummary', () => {
  it('maps a fixed-price graded listing with shipping', () => {
    const r = mapItemSummary('ebay_us', {
      itemId: 'v1|123|0', title: 'Charizard 4/102 PSA 9', itemWebUrl: 'https://www.ebay.com/itm/123',
      itemAffiliateWebUrl: 'https://www.ebay.com/itm/123?mkcid=1&campid=555',
      price: { value: '2500.00', currency: 'USD' }, conditionId: '2750', condition: 'Graded',
      buyingOptions: ['FIXED_PRICE', 'BEST_OFFER'], itemLocation: { country: 'US' },
      seller: { username: 'cards4u', feedbackPercentage: '99.7' },
      shippingOptions: [{ shippingCost: { value: '45.00', currency: 'USD' } }, { shippingCost: { value: '25.00', currency: 'USD' } }],
    });
    expect(r).toMatchObject({
      externalId: 'v1|123|0', price: 2500, currency: 'USD', shipping: 25, listingType: 'best_offer',
      url: 'https://www.ebay.com/itm/123?mkcid=1&campid=555', sellerFeedbackPct: 99.7, itemCountry: 'US', conditionId: '2750',
    });
  });

  it('uses the current bid for auctions and unknown shipping when calculated', () => {
    const r = mapItemSummary('ebay_de', {
      itemId: 'v1|9|0', title: 'Glurak', itemWebUrl: 'u', buyingOptions: ['AUCTION'],
      currentBidPrice: { value: '120.50', currency: 'EUR' }, shippingOptions: [{ shippingCostType: 'CALCULATED' }],
    });
    expect(r).toMatchObject({ price: 120.5, currency: 'EUR', listingType: 'auction', shipping: null });
  });

  it('skips items without a price', () => {
    expect(mapItemSummary('ebay_us', { itemId: 'x', title: 't', itemWebUrl: 'u' })).toBeNull();
  });
});

describe('EbayListingSource', () => {
  it('gets a token once and sends marketplace + location headers', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      if (String(url).includes('/oauth2/token')) return new Response(JSON.stringify({ access_token: 'T0K', expires_in: 7200 }));
      return new Response(JSON.stringify({ itemSummaries: [{ itemId: 'v1|1|0', title: 'Pikachu 025/165 PSA 10', itemWebUrl: 'u', price: { value: '40', currency: 'GBP' } }] }));
    }) as unknown as typeof fetch;

    const src = new EbayListingSource({ clientId: 'id', clientSecret: 'secret', affiliateCampaignId: '555' }, fetchImpl);
    const a = await src.search({ marketplace: 'ebay_gb', q: 'Pikachu 025/165', graded: true, deliveryCountry: 'HU' });
    await src.search({ marketplace: 'ebay_gb', q: 'Pikachu 025/165' });

    expect(a).toHaveLength(1);
    expect(calls.filter((c) => c.url.includes('oauth2')).length).toBe(1);
    const token = calls[0]!;
    expect((token.init.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from('id:secret').toString('base64')}`);
    const search = calls[1]!;
    const url = new URL(search.url);
    expect(url.pathname).toBe('/buy/browse/v1/item_summary/search');
    expect(url.searchParams.get('category_ids')).toBe('183454');
    expect(url.searchParams.get('filter')).toBe('buyingOptions:{FIXED_PRICE|AUCTION|BEST_OFFER},conditionIds:{2750},deliveryCountry:HU');
    const h = search.init.headers as Record<string, string>;
    expect(h.authorization).toBe('Bearer T0K');
    expect(h['x-ebay-c-marketplace-id']).toBe('EBAY_GB');
    expect(h['x-ebay-c-enduserctx']).toBe('contextualLocation=country%3DHU,affiliateCampaignId=555');
  });
});

describe('DemoListingSource', () => {
  it('returns demo listings filtered by graded flag', async () => {
    const src = new DemoListingSource();
    const all = await src.search({ marketplace: 'ebay_us', q: 'Charizard 4/102' });
    const graded = await src.search({ marketplace: 'ebay_us', q: 'Charizard 4/102', graded: true });
    expect(all.length).toBeGreaterThan(graded.length);
    expect(graded.every((l) => l.conditionId === '2750' && l.demo)).toBe(true);
    expect(await src.search({ marketplace: 'ebay_us', q: 'Blastoise' })).toEqual([]);
  });
});
