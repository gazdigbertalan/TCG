import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAppAuth } from './auth';
import { API_URL } from './config';
import { usePrefs } from './prefs';
import type { AlertsResponse, CardDetail, CardHistory, CollectionInput, CollectionResponse, ScanMatch, ScanCandidate, CardSummary, HotDealsResponse, Listing, ListingFilter, ListingsResponse, Me, PriceCheckInput, PriceCheckResult, Product, ProductKind, ProductsResponse, WatchesResponse, WatchInput } from './types';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function useApi() {
  const { getToken } = useAppAuth();
  return async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await getToken();
    const res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        accept: 'application/json',
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
    if (!res.ok) throw new ApiError(res.status, `${res.status} ${await res.text()}`);
    return res.json() as Promise<T>;
  };
}

export function useCardSearch(q: string, setId: string | null = null) {
  const api = useApi();
  const { currency } = usePrefs();
  const query = q.trim();
  return useQuery({
    queryKey: ['cards', 'search', query, setId, currency],
    queryFn: () => api<{ items: CardSummary[] }>(`/v1/cards/search?limit=30&currency=${currency}&q=${encodeURIComponent(query)}${setId ? `&setId=${setId}` : ''}`),
    enabled: query.length >= 2,
    staleTime: 5 * 60_000,
    placeholderData: (prev) => prev,
  });
}

export interface SearchSet { id: string; name: string; series: string | null; releaseDate: string | null; count: number }

/** The sets a card search's results come from (the set chips), newest first */
export function useSearchSets(q: string) {
  const api = useApi();
  const query = q.trim();
  return useQuery({
    queryKey: ['cards', 'search-sets', query],
    queryFn: () => api<{ items: SearchSet[] }>(`/v1/cards/search/sets?q=${encodeURIComponent(query)}`),
    enabled: query.length >= 2,
    staleTime: 5 * 60_000,
  });
}

export function useCard(id: string) {
  const api = useApi();
  const { currency } = usePrefs();
  return useQuery({
    queryKey: ['cards', id, currency],
    queryFn: () => api<CardDetail>(`/v1/cards/${id}?currency=${currency}`),
    placeholderData: (prev) => prev,
    staleTime: 10 * 60_000,
  });
}

export function useCardHistory(cardId: string, grade: string, days: number) {
  const api = useApi();
  const { currency } = usePrefs();
  return useQuery({
    queryKey: ['history', cardId, grade, days, currency],
    queryFn: () => api<CardHistory>(`/v1/cards/${cardId}/history?grade=${encodeURIComponent(grade)}&days=${days}&currency=${currency}`),
    staleTime: 10 * 60_000,
    placeholderData: (prev) => prev,
  });
}

function filterParams(f: ListingFilter, currency: string, country: string) {
  const p = new URLSearchParams({ currency, country, grading: f.grading, sort: f.sort });
  if (f.grader) p.set('graders', f.grader);
  if (f.minGrade != null) p.set('minGrade', String(f.minGrade));
  if (f.type !== 'all') p.set('type', f.type);
  return p;
}

/**
 * Listings already stored on the server show at once; the marketplace check (seconds on a first visit)
 * runs alongside and replaces them when it lands.
 */
export function useCardListings(cardId: string, f: ListingFilter) {
  const api = useApi();
  const { currency, country } = usePrefs();
  const key = ['listings', 'card', cardId, f, currency, country];
  const live = useQuery({
    queryKey: key,
    queryFn: () => api<ListingsResponse>(`/v1/cards/${cardId}/listings?${filterParams(f, currency, country)}`),
    staleTime: 2 * 60_000,
    placeholderData: (prev) => prev,
  });
  const stored = useQuery({
    queryKey: [...key, 'stored'],
    queryFn: () => {
      const p = filterParams(f, currency, country);
      p.set('refresh', 'never');
      return api<ListingsResponse>(`/v1/cards/${cardId}/listings?${p}`);
    },
    staleTime: 2 * 60_000,
    enabled: !live.data,
  });
  const early = !live.data && stored.data?.items.length ? stored.data : undefined;
  return {
    data: live.data ?? early,
    isLoading: !live.data && !early && live.isLoading,
    error: live.data || early ? null : live.error,
    /** stored listings are showing while the marketplace is being checked */
    updating: !!early && live.isFetching,
  };
}

/** The listings a median ask was taken from (stored listings of the card or product, nothing re-fetched from eBay). */
export function useAskSample(listing: Listing, enabled: boolean) {
  const api = useApi();
  const { currency, country } = usePrefs();
  const ids = listing.deal?.reference.sampleIds ?? [];
  return useQuery({
    queryKey: ['askSample', listing.product?.id ?? listing.card.id, currency, country, ids.join(',')],
    queryFn: async () => {
      const want = new Set(ids);
      if (listing.product) {
        const r = await api<ListingsResponse>(`/v1/products/${listing.product.id}/listings?${new URLSearchParams({ currency, country, sort: 'price', refresh: 'never' })}`);
        return r.items.filter((l) => want.has(l.id));
      }
      // exactly the listings the median was taken from, however many cheaper copies of other grades or conditions exist
      const r = await api<ListingsResponse>(`/v1/cards/${listing.card.id}/listings/sample`, {
        method: 'POST', body: JSON.stringify({ ids, currency, country }),
      });
      return r.items;
    },
    enabled: enabled && ids.length > 0,
    staleTime: 2 * 60_000,
  });
}

export function useProducts(q: string, kind: ProductKind | null) {
  const api = useApi();
  const { currency } = usePrefs();
  const query = q.trim();
  return useQuery({
    queryKey: ['products', query, kind, currency],
    queryFn: () => {
      const p = new URLSearchParams({ currency, limit: '80' });
      if (query) p.set('q', query);
      if (kind) p.set('kind', kind);
      return api<ProductsResponse>(`/v1/products?${p}`);
    },
    staleTime: 2 * 60_000,
    placeholderData: (prev) => prev,
  });
}

export function useProduct(id: string) {
  const api = useApi();
  return useQuery({ queryKey: ['products', 'one', id], queryFn: () => api<Product>(`/v1/products/${id}`), staleTime: 60 * 60_000 });
}

/** Like useCardListings: stored listings at once, the marketplace check alongside. */
export function useProductListings(productId: string, f: ListingFilter) {
  const api = useApi();
  const qc = useQueryClient();
  const { currency, country } = usePrefs();
  const key = ['listings', 'product', productId, f.type, f.sort, currency, country];
  const params = (refresh?: string) => {
    const p = new URLSearchParams({ currency, sort: f.sort, type: f.type });
    if (country) p.set('country', country);
    if (refresh) p.set('refresh', refresh);
    return `/v1/products/${productId}/listings?${p}`;
  };
  const live = useQuery({ queryKey: key, queryFn: () => api<ListingsResponse>(params()), staleTime: 2 * 60_000, placeholderData: (prev) => prev });
  const stored = useQuery({ queryKey: [...key, 'stored'], queryFn: () => api<ListingsResponse>(params('never')), staleTime: 2 * 60_000, enabled: !live.data });
  const early = !live.data && stored.data?.items.length ? stored.data : undefined;
  return {
    data: live.data ?? early,
    isLoading: !live.data && !early && live.isLoading,
    error: live.data || early ? null : live.error,
    updating: !!early && live.isFetching,
    /** pull-to-refresh: skip the server cache */
    forceRefresh: async () => qc.setQueryData(key, await api<ListingsResponse>(params('force'))),
  };
}

/** Pull-to-refresh: re-fetch the card's listings from the marketplace, skipping the server cache. */
export function useForceRefreshCard(cardId: string, f: ListingFilter) {
  const api = useApi();
  const qc = useQueryClient();
  const { currency, country } = usePrefs();
  return async () => {
    const p = filterParams(f, currency, country);
    p.set('refresh', 'force');
    const data = await api<ListingsResponse>(`/v1/cards/${cardId}/listings?${p}`);
    qc.setQueryData(['listings', 'card', cardId, f, currency, country], data);
  };
}

export function useListingSearch(q: string, f: ListingFilter) {
  const api = useApi();
  const { currency, country } = usePrefs();
  const query = q.trim();
  return useQuery({
    queryKey: ['listings', 'search', query, f, currency, country],
    queryFn: () => {
      const p = filterParams(f, currency, country);
      p.set('q', query);
      return api<ListingsResponse>(`/v1/listings/search?${p}`);
    },
    enabled: query.length >= 2,
    staleTime: 2 * 60_000,
    placeholderData: (prev) => prev,
  });
}

// ───────────── account, watchlist, alerts ─────────────

export function useMe() {
  const api = useApi();
  return useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/v1/me'), staleTime: 60_000 });
}

/** Deal labels, ask medians, under-market alerts and hot deals: off until eBay allows them (server switch). */
export function useDealLabels(): boolean {
  return useMe().data?.features?.dealLabels ?? false;
}

export function useWatches(cardId?: string) {
  const api = useApi();
  const { currency } = usePrefs();
  return useQuery({
    queryKey: ['watches', cardId ?? 'all', currency],
    queryFn: () => api<WatchesResponse>(`/v1/watches${cardId ? `?cardId=${cardId}` : ''}`),
    staleTime: 30_000,
  });
}

export function useSaveWatch() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, cardId, input }: { id?: string; cardId: string; input: WatchInput }) => id
      ? api(`/v1/watches/${id}`, { method: 'PATCH', body: JSON.stringify(input) })
      : api(`/v1/watches`, { method: 'POST', body: JSON.stringify({ cardId, ...input }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['watches'] }),
  });
}

export function useDeleteWatch() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/v1/watches/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['watches'] }),
  });
}

export function useAlerts(kind?: 'watch' | 'hot_deal') {
  const api = useApi();
  return useQuery({
    queryKey: ['alerts', kind ?? 'all'],
    queryFn: () => api<AlertsResponse>(`/v1/alerts${kind ? `?kind=${kind}` : ''}`),
    refetchInterval: 60_000,
  });
}

export function useMarkRead() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) => api('/v1/alerts/read', { method: 'POST', body: JSON.stringify(ids ? { ids } : {}) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['alerts'] }),
  });
}

export function useDeleteAlerts() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => api('/v1/alerts/delete', { method: 'POST', body: JSON.stringify({ ids }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['alerts'] }),
  });
}

export function useHotDeals() {
  const api = useApi();
  const { currency } = usePrefs();
  return useQuery({
    queryKey: ['hot-deals', currency],
    queryFn: () => api<HotDealsResponse>('/v1/hot-deals'),
    refetchInterval: 60_000,
  });
}

// ───────────────────────── scanner + collection ─────────────────────────

/** Match OCR lines (or typed text) to catalog cards. */
/** Card identification from a text or screenshot text; the server reads it and forgets it. */
export function usePriceCheck() {
  const api = useApi();
  const { currency, country } = usePrefs();
  return (input: PriceCheckInput) =>
    api<PriceCheckResult>('/v1/identify', { method: 'POST', body: JSON.stringify({ ...input, currency, ...(country ? { country } : {}) }) });
}

export function useScanMatch() {
  const api = useApi();
  return async (lines: string[], limit = 3): Promise<ScanMatch> => {
    const t0 = Date.now();
    const m = await api<ScanMatch>('/v1/scan/match', { method: 'POST', body: JSON.stringify({ lines, limit }) });
    return { ...m, via: 'text' as const, ms: Date.now() - t0 };
  };
}

/** let the server load the image model while the user aims or picks a photo (best effort) */
export function useScanWarmUp() {
  const api = useApi();
  return () => { api('/v1/scan/warm', { method: 'POST', body: '{}' }).catch(() => {}); };
}

/** Match a card photo by how it looks (OCR lines break ties); falls back to the text match if the server cannot. */
export function useImageMatch() {
  const api = useApi();
  return async (image: string, lines: string[], framed = true, limit = 3) => {
    // a slow server (model still loading) must not leave the spinner going: give up after 20 s
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20_000);
    const t0 = Date.now();
    try {
      const m = await api<ScanMatch>('/v1/scan/image', { method: 'POST', signal: ctl.signal, body: JSON.stringify({ image, lines: lines.slice(0, 120), framed, limit }) });
      return { ...m, via: m.via ?? ('image' as const), ms: Date.now() - t0 };
    } catch (e) {
      if (!lines.length) throw e;
      const m = await api<ScanMatch>('/v1/scan/match', { method: 'POST', body: JSON.stringify({ lines, limit }) });
      return { ...m, via: 'text' as const, ms: Date.now() - t0 };
    } finally {
      clearTimeout(timer);
    }
  };
}

/** The text read off one card of a binder page decides among its picture guesses (ids only go out). */
export function useScanRerank() {
  const api = useApi();
  return (ids: string[], lines: string[], image?: string | null) =>
    api<{ order: string[]; read: string; changed: boolean; added?: ScanCandidate[]; why?: string; fromRank?: number }>('/v1/scan/rerank', {
      method: 'POST', body: JSON.stringify({ ids: ids.slice(0, 50), lines: lines.slice(0, 120), ...(image ? { image } : {}) }),
    });
}

/** Every card in a gallery picture (a binder page, cards on a table), in reading order; one card = the single match. */
export function useImageMatchMulti() {
  const api = useApi();
  return async (image: string, lines: string[], limit = 3, debug = false): Promise<ScanMatch[]> => {
    // a binder page is up to 9 matches in one answer: give it longer than the single scan's 20 s
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 60_000);
    const t0 = Date.now();
    try {
      const r = await api<{ cards: ScanMatch[]; parsed: ScanMatch['parsed']; via?: 'image' | 'text'; debugId?: string }>('/v1/scan/image-multi', {
        method: 'POST', signal: ctl.signal, body: JSON.stringify({ image, lines: lines.slice(0, 120), limit, ...(debug ? { debug: true } : {}) }),
      });
      const ms = Date.now() - t0;
      return r.cards.map((m) => ({ ...m, parsed: m.parsed ?? r.parsed, via: m.via ?? r.via ?? ('image' as const), ms, debugId: r.debugId }));
    } finally {
      clearTimeout(timer);
    }
  };
}

export function useCollection() {
  const api = useApi();
  const { currency } = usePrefs();
  return useQuery({
    queryKey: ['collection', currency],
    queryFn: () => api<CollectionResponse>(`/v1/collection?currency=${currency}`),
    placeholderData: (prev) => prev,
  });
}

export function useSaveCollectionItem() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, cardId, input }: { id?: string; cardId: string; input: CollectionInput }) => id
      ? api(`/v1/collection/${id}`, { method: 'PATCH', body: JSON.stringify(input) })
      : api(`/v1/collection`, { method: 'POST', body: JSON.stringify({ cardId, ...input }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['collection'] }),
  });
}

export function useDeleteCollectionItem() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/v1/collection/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['collection'] }),
  });
}

export type MatchReportReason = 'wrong_card' | 'wrong_printing' | 'wrong_grade';

/** "Not this card": tell us a listing is on the wrong card, printing or grade. */
export function useReportListing() {
  const api = useApi();
  return useMutation({
    mutationFn: ({ listingId, reason }: { listingId: string; reason: MatchReportReason }) =>
      api(`/v1/listings/${listingId}/report`, { method: 'POST', body: JSON.stringify({ reason }) }),
  });
}
