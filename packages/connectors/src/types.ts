import type { CatalogCardBrief, CatalogCardDetail, CatalogSet } from '@tcg/core';

/** A metadata catalog (cards, sets, images, optionally raw reference prices). */
export interface CatalogSource {
  readonly id: string; // 'tcgdex', 'pokemontcg'
  readonly game: string; // 'pokemon'
  listSets(): Promise<CatalogSet[]>;
  listSetCards(setSourceId: string): Promise<{ set: CatalogSet; cards: CatalogCardBrief[] }>;
  getCard(cardSourceId: string): Promise<CatalogCardDetail | null>;
}

/** Marketplaces we search. EU sites matter most: no import VAT or customs for EU buyers. */
export const MARKETPLACES = {
  ebay_us: { ebayId: 'EBAY_US', name: 'eBay US', currency: 'USD', country: 'US' },
  ebay_gb: { ebayId: 'EBAY_GB', name: 'eBay UK', currency: 'GBP', country: 'GB' },
  ebay_de: { ebayId: 'EBAY_DE', name: 'eBay DE', currency: 'EUR', country: 'DE' },
  ebay_fr: { ebayId: 'EBAY_FR', name: 'eBay FR', currency: 'EUR', country: 'FR' },
  ebay_it: { ebayId: 'EBAY_IT', name: 'eBay IT', currency: 'EUR', country: 'IT' },
  ebay_es: { ebayId: 'EBAY_ES', name: 'eBay ES', currency: 'EUR', country: 'ES' },
  ebay_nl: { ebayId: 'EBAY_NL', name: 'eBay NL', currency: 'EUR', country: 'NL' },
} as const;

export type MarketplaceId = keyof typeof MARKETPLACES;
export const MARKETPLACE_IDS = Object.keys(MARKETPLACES) as [MarketplaceId, ...MarketplaceId[]];

export interface ListingQuery {
  marketplace: MarketplaceId;
  /** Keywords, e.g. "Charizard 4/102" */
  q: string;
  /** true = graded only, false = ungraded only, undefined = both */
  graded?: boolean;
  /** Search sealed products instead of single cards: eBay keeps packs and boxes in their own categories */
  sealed?: 'packs' | 'boxes';
  limit?: number;
  /** ISO country the buyer is in: shipping costs are quoted to it (e.g. 'HU') */
  deliveryCountry?: string;
  /** Known raw market price of the card in EUR. Only the demo source uses it, to price generated listings. */
  rawPriceHintEur?: number;
  /**
   * Pages of `limit` results to read (default 1). When the marketplace holds more than that, one more page
   * sorted by price is read, so the cheapest listings are never missed.
   */
  maxPages?: number;
  /** Filled in by the source: marketplace calls made and how many listings the marketplace reports in all */
  stats?: { calls: number; total: number | null };
}

/** A listing as the marketplace reports it, before grading/matching. */
export interface RawListing {
  marketplaceId: MarketplaceId;
  externalId: string;
  title: string;
  url: string;
  imageUrl: string | null;
  price: number;
  currency: string;
  /** null = unknown / calculated at checkout */
  shipping: number | null;
  shippingCurrency: string | null;
  listingType: 'fixed' | 'auction' | 'best_offer';
  seller: string | null;
  sellerFeedbackPct: number | null;
  itemCountry: string | null;
  conditionId: string | null;
  condition: string | null;
  endsAt: string | null;
  /** True for generated demo data (no real marketplace behind it) */
  demo?: boolean;
  raw: unknown;
}

export interface ListingSource {
  readonly id: string;
  search(q: ListingQuery): Promise<RawListing[]>;
}
