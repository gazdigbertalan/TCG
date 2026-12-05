import type { CatalogCardBrief, CatalogCardDetail, CatalogSet } from '@tcg/core';

/** A metadata catalog (cards, sets, images, optionally raw reference prices). */
export interface CatalogSource {
  readonly id: string; // 'tcgdex', 'pokemontcg'
  readonly game: string; // 'pokemon'
  listSets(): Promise<CatalogSet[]>;
  listSetCards(setSourceId: string): Promise<{ set: CatalogSet; cards: CatalogCardBrief[] }>;
  getCard(cardSourceId: string): Promise<CatalogCardDetail | null>;
}

export type MarketplaceId = 'ebay_us' | 'ebay_gb' | 'ebay_de';

export interface ListingQuery {
  marketplace: MarketplaceId;
  /** Keywords, e.g. "Charizard 4/102" */
  q: string;
  /** true = graded only, false = ungraded only, undefined = both */
  graded?: boolean;
  limit?: number;
  /** ISO country the buyer is in: shipping costs are quoted to it (e.g. 'HU') */
  deliveryCountry?: string;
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
