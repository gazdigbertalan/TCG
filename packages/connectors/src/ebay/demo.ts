import { readFileSync } from 'node:fs';
import type { ListingQuery, ListingSource, RawListing } from '../types.js';
import { mapItemSummary, type EbaySearchResponse } from './mapper.js';
import { EBAY_CONDITION } from './source.js';

interface DemoFile {
  queries: Record<string, string[]>;
  responses: Record<string, Record<string, EbaySearchResponse>>;
}

/**
 * Offline stand-in for the eBay Browse API, used when no eBay keys are configured.
 * Returns hand-written DEMO listings (marked demo: true) for a few popular cards, so the whole
 * pipeline — grading, matching, filtering, UI — can be developed and shown without credentials.
 */
export class DemoListingSource implements ListingSource {
  readonly id = 'ebay-demo';
  private data: DemoFile;

  constructor() {
    this.data = JSON.parse(readFileSync(new URL('./fixtures/demo-listings.json', import.meta.url), 'utf8')) as DemoFile;
  }

  async search(q: ListingQuery): Promise<RawListing[]> {
    const words = q.q.toLowerCase();
    const key = Object.entries(this.data.queries).find(([, kws]) => kws.every((k) => words.includes(k)))?.[0];
    if (!key) return [];
    const res = this.data.responses[key]?.[q.marketplace];
    return (res?.itemSummaries ?? [])
      .filter((it) => q.graded === undefined || (it.conditionId === EBAY_CONDITION.graded) === q.graded)
      .slice(0, q.limit ?? 100)
      .map((it) => mapItemSummary(q.marketplace, it))
      .filter((x): x is RawListing => x !== null)
      .map((x) => ({ ...x, demo: true }));
  }
}
