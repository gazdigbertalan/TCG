import type { MarketplaceId, RawListing } from '../types.js';

/** Subset of the Browse API `ItemSummary` we use. */
export interface EbayItemSummary {
  itemId: string;
  legacyItemId?: string;
  title: string;
  price?: { value: string; currency: string };
  currentBidPrice?: { value: string; currency: string };
  image?: { imageUrl: string };
  thumbnailImages?: { imageUrl: string }[];
  itemWebUrl: string;
  itemAffiliateWebUrl?: string;
  seller?: { username?: string; feedbackPercentage?: string; feedbackScore?: number };
  condition?: string;
  conditionId?: string;
  shippingOptions?: { shippingCostType?: string; shippingCost?: { value: string; currency: string } }[];
  buyingOptions?: string[];
  itemLocation?: { country?: string; postalCode?: string };
  itemEndDate?: string;
}

export interface EbaySearchResponse {
  total?: number;
  next?: string;
  itemSummaries?: EbayItemSummary[];
}

const num = (v: string | undefined) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

export function mapItemSummary(marketplaceId: MarketplaceId, it: EbayItemSummary): RawListing | null {
  const isAuction = it.buyingOptions?.includes('AUCTION') && !it.buyingOptions.includes('FIXED_PRICE');
  const money = (isAuction ? it.currentBidPrice : undefined) ?? it.price ?? it.currentBidPrice;
  const price = num(money?.value);
  if (price == null || !money) return null;

  // Cheapest fixed shipping option to the buyer's location; CALCULATED without a cost → unknown
  const costs = (it.shippingOptions ?? [])
    .map((o) => o.shippingCost)
    .filter((c): c is { value: string; currency: string } => !!c && num(c.value) != null)
    .sort((a, b) => Number(a.value) - Number(b.value));

  return {
    marketplaceId,
    externalId: it.itemId,
    title: it.title,
    // Affiliate URL (eBay Partner Network) when the request carried a campaign id
    url: it.itemAffiliateWebUrl ?? it.itemWebUrl,
    imageUrl: it.image?.imageUrl || it.thumbnailImages?.[0]?.imageUrl || null,
    price,
    currency: money.currency,
    shipping: costs[0] ? Number(costs[0].value) : null,
    shippingCurrency: costs[0]?.currency ?? null,
    listingType: isAuction ? 'auction' : it.buyingOptions?.includes('BEST_OFFER') ? 'best_offer' : 'fixed',
    seller: it.seller?.username ?? null,
    sellerFeedbackPct: num(it.seller?.feedbackPercentage),
    itemCountry: it.itemLocation?.country ?? null,
    conditionId: it.conditionId ?? null,
    condition: it.condition ?? null,
    endsAt: it.itemEndDate ?? null,
    raw: it,
  };
}
