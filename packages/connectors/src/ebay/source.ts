import { fetchJson } from '../http.js';
import { MARKETPLACES, type ListingQuery, type ListingSource, type MarketplaceId, type RawListing } from '../types.js';
import { mapItemSummary, type EbaySearchResponse } from './mapper.js';

export interface EbayConfig {
  clientId: string;
  clientSecret: string;
  /** eBay Partner Network campaign id: listing URLs become affiliate links */
  affiliateCampaignId?: string;
  /** 'production' (api.ebay.com) or 'sandbox' (api.sandbox.ebay.com) */
  env?: 'production' | 'sandbox';
  /** Category per marketplace; 183454 = "CCG Individual Cards" */
  categoryIds?: Partial<Record<MarketplaceId, string>>;
}

const DEFAULT_CATEGORY = '183454';
/** 183456 = "CCG Sealed Packs", 261044 = "CCG Sealed Boxes" */
export const SEALED_CATEGORY = { packs: '183456', boxes: '261044' } as const;
/** Trading-card condition ids: 2750 = Graded, 4000 = Ungraded */
export const EBAY_CONDITION = { graded: '2750', ungraded: '4000' } as const;

/**
 * eBay Browse API (item_summary/search) with an application token
 * (OAuth client-credentials grant, cached until shortly before expiry).
 */
export class EbayListingSource implements ListingSource {
  readonly id = 'ebay';
  private base: string;
  private token: { value: string; expiresAt: number } | null = null;
  private tokenPromise: Promise<string> | null = null;

  constructor(private cfg: EbayConfig, private fetchImpl: typeof fetch = fetch) {
    this.base = cfg.env === 'sandbox' ? 'https://api.sandbox.ebay.com' : 'https://api.ebay.com';
  }

  private async getToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value;
    this.tokenPromise ??= (async () => {
      try {
        const res = await this.fetchImpl(`${this.base}/identity/v1/oauth2/token`, {
          method: 'POST',
          headers: {
            'content-type': 'application/x-www-form-urlencoded',
            authorization: `Basic ${Buffer.from(`${this.cfg.clientId}:${this.cfg.clientSecret}`).toString('base64')}`,
          },
          body: new URLSearchParams({ grant_type: 'client_credentials', scope: 'https://api.ebay.com/oauth/api_scope' }),
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) throw new Error(`eBay token request failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
        const body = (await res.json()) as { access_token: string; expires_in: number };
        this.token = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
        return body.access_token;
      } finally {
        this.tokenPromise = null;
      }
    })();
    return this.tokenPromise;
  }

  buildSearchUrl(q: ListingQuery, page: { offset?: number; sort?: 'price' } = {}): string {
    const params = new URLSearchParams({
      q: q.q,
      category_ids: q.sealed ? SEALED_CATEGORY[q.sealed] : (this.cfg.categoryIds?.[q.marketplace] ?? DEFAULT_CATEGORY),
      limit: String(Math.min(q.limit ?? 100, 200)),
    });
    if (page.offset) params.set('offset', String(page.offset));
    if (page.sort) params.set('sort', page.sort);
    const filters = ['buyingOptions:{FIXED_PRICE|AUCTION|BEST_OFFER}'];
    if (q.graded === true) filters.push(`conditionIds:{${EBAY_CONDITION.graded}}`);
    if (q.graded === false) filters.push(`conditionIds:{${EBAY_CONDITION.ungraded}}`);
    if (q.deliveryCountry) filters.push(`deliveryCountry:${q.deliveryCountry}`);
    params.set('filter', filters.join(','));
    return `${this.base}/buy/browse/v1/item_summary/search?${params}`;
  }

  /**
   * Every listing up to `maxPages` pages (eBay's best-match order). A query with more listings than that also
   * gets its cheapest page (sorted by price), so a bargain beyond the last page read is not missed.
   */
  async search(q: ListingQuery): Promise<RawListing[]> {
    const limit = Math.min(q.limit ?? 100, 200);
    const pages = Math.max(1, q.maxPages ?? 1);
    const out = new Map<string, RawListing>();
    let total: number | null = null;
    let calls = 0;
    let offset = 0;
    for (let p = 0; p < pages; p++) {
      const body = await this.page(q, { offset });
      calls++;
      total = body?.total ?? null;
      for (const it of body?.itemSummaries ?? []) {
        const r = mapItemSummary(q.marketplace, it);
        if (r && !out.has(r.externalId)) out.set(r.externalId, r);
      }
      offset += limit;
      if (!body?.next || total == null || offset >= total) break;
    }
    if (total != null && total > offset) {
      const body = await this.page(q, { sort: 'price' });
      calls++;
      for (const it of body?.itemSummaries ?? []) {
        const r = mapItemSummary(q.marketplace, it);
        if (r && !out.has(r.externalId)) out.set(r.externalId, r);
      }
    }
    if (q.stats) { q.stats.calls += calls; q.stats.total = total; }
    return [...out.values()];
  }

  private async page(q: ListingQuery, page: { offset?: number; sort?: 'price' }) {
    const token = await this.getToken();
    const ctx = [
      q.deliveryCountry ? `contextualLocation=${encodeURIComponent(`country=${q.deliveryCountry}`)}` : null,
      this.cfg.affiliateCampaignId ? `affiliateCampaignId=${this.cfg.affiliateCampaignId}` : null,
    ].filter(Boolean).join(',');
    return fetchJson<EbaySearchResponse>(this.buildSearchUrl(q, page), {
      headers: {
        authorization: `Bearer ${token}`,
        'x-ebay-c-marketplace-id': MARKETPLACES[q.marketplace].ebayId,
        ...(ctx ? { 'x-ebay-c-enduserctx': ctx } : {}),
      },
      fetchImpl: this.fetchImpl,
    });
  }
}
