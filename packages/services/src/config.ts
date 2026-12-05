import { DEFAULT_LANDED, type LandedConfig } from '@tcg/core';
import { MARKETPLACE_IDS, DemoListingSource, EbayListingSource, type ListingSource, type MarketplaceId } from '@tcg/connectors';

export interface ListingsConfig {
  source: ListingSource;
  marketplaces: MarketplaceId[];
  deliveryCountry: string;
  /** Re-fetch a query from the marketplace only when the cached result is older than this */
  maxAgeMinutes: number;
  /** Import duty / clearance-fee assumptions for the landed-cost estimate */
  landed: LandedConfig;
}

const ALL: MarketplaceId[] = [...MARKETPLACE_IDS];

/** eBay when keys are configured, otherwise the offline DEMO source. */
export function listingsConfigFromEnv(env: NodeJS.ProcessEnv = process.env): ListingsConfig {
  const marketplaces = (env.EBAY_MARKETPLACES ?? ALL.join(','))
    .split(',').map((s) => s.trim()).filter((s): s is MarketplaceId => (ALL as string[]).includes(s));
  const source: ListingSource = env.EBAY_CLIENT_ID && env.EBAY_CLIENT_SECRET
    ? new EbayListingSource({
        clientId: env.EBAY_CLIENT_ID,
        clientSecret: env.EBAY_CLIENT_SECRET,
        affiliateCampaignId: env.EBAY_CAMPAIGN_ID || undefined,
        env: env.EBAY_ENV === 'sandbox' ? 'sandbox' : 'production',
      })
    : new DemoListingSource();
  return {
    source,
    marketplaces: marketplaces.length ? marketplaces : ALL,
    deliveryCountry: env.DELIVERY_COUNTRY ?? 'HU',
    maxAgeMinutes: Number(env.LISTINGS_MAX_AGE_MIN ?? 15),
    landed: {
      dutyPct: Number(env.IMPORT_DUTY_PCT ?? DEFAULT_LANDED.dutyPct),
      clearanceFeeEur: Number(env.IMPORT_CLEARANCE_FEE_EUR ?? DEFAULT_LANDED.clearanceFeeEur),
      iossLimitEur: DEFAULT_LANDED.iossLimitEur,
    },
  };
}
