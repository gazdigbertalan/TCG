// Mirrors the API responses (apps/api/src/routes/cards.ts).
export interface CardSummary {
  id: string;
  name: string;
  number: string;
  rarity: string | null;
  imageUrl: string | null;
  set: { id: string; name: string; code: string; officialCount: number | null; releaseDate: string | null; series: string | null };
  priceHint: { value: number; currency: string; source: string } | null;
}

export interface ReferencePrice {
  variant: string;
  gradeKey: string;
  source: string;
  priceType: string;
  value: number;
  currency: string;
  asOfDate: string;
  sampleSize: number | null;
  /** the value in the display currency (latest FX) */
  display?: { value: number; currency: string } | null;
}

export interface CardDetail extends CardSummary {
  category: string | null;
  illustrator: string | null;
  variants: Record<string, boolean> | null;
  referencePrices: ReferencePrice[];
}

export interface Listing {
  id: string;
  marketplace: string;
  title: string;
  url: string;
  imageUrl: string | null;
  price: number;
  shipping: number | null;
  currency: string;
  total: number | null;
  listingType: 'fixed' | 'auction' | 'best_offer';
  grader: string | null;
  grade: number | null;
  gradeKey: string;
  certNo: string | null;
  seller: string | null;
  sellerFeedbackPct: number | null;
  itemCountry: string | null;
  endsAt: string | null;
  /** when the listing was last seen on eBay */
  lastSeenAt?: string;
  demo: boolean;
  card: { id: string; name: string; number: string; setName: string; setOfficialCount: number | null; imageUrl: string | null };
  /** Set for sealed product listings (then `card` describes the product) */
  product?: { id: string; kind: ProductKind; name: string } | null;
  /** Sealed only: a lone box well under the other asks */
  hotDeal?: boolean;
  converted: { currency: string; price: number; shipping: number | null; total: number | null } | null;
  landed: LandedCost | null;
  deal: Deal | null;
}

export interface LandedCost {
  /** eu: no import charges · ioss: VAT added by eBay at checkout · import: VAT + clearance fee on delivery */
  regime: 'eu' | 'ioss' | 'import' | 'unknown';
  fromCountry: string | null;
  vatRate: number;
  vat: number;
  duty: number;
  fees: number;
  total: number;
  currency: string;
  shippingKnown: boolean;
}

export interface Deal {
  label: 'underpriced' | 'fair' | 'overpriced';
  diffPct: number;
  /** 70 %+ under the reference: almost always a fake, a copy or a damaged card */
  suspicious?: boolean;
  /** compared with fewer than 10 asks: a rough guide only */
  thin?: boolean;
  reference: {
    value: number;
    currency: string;
    source: string;
    priceType: string;
    gradeKey: string;
    sampleSize: number | null;
    displayValue: number;
    displayCurrency: string;
    /** median of asks: the listings it was taken from */
    sampleIds?: string[];
  };
}

export interface ListingsResponse {
  source: string;
  demo: boolean;
  currency: string;
  fxDate: string | null;
  deliveryCountry: string;
  items: Listing[];
}

export interface ListingFilter {
  grading: 'all' | 'raw' | 'graded';
  grader: string | null;
  minGrade: number | null;
  sort: 'price' | 'deal' | 'ending';
  /** buyNow = fixed price only, auction = auctions only */
  type: 'all' | 'buyNow' | 'auction';
}

export interface WatchQuery { grading: 'all' | 'raw' | 'graded'; grader: string | null; minGrade: number | null }

export interface Watch {
  id: string;
  cardId: string;
  query: WatchQuery;
  targetPrice: number | null;
  targetCurrency: string | null;
  notifyUnderpriced: boolean;
  /** price-cut alert threshold, %; null = off */
  dropPct: number | null;
  createdAt: string;
  card: { name: string; number: string; imageUrl: string | null; setName: string; setOfficialCount: number | null };
  listingCount: number;
  lowest: { total: number; currency: string; grade: string } | null;
  bestDeal: { diffPct: number; label: Deal['label']; grade: string } | null;
}

export interface WatchesResponse { limit: number | null; items: Watch[] }

export interface WatchInput {
  grading?: 'all' | 'raw' | 'graded';
  grader?: string | null;
  minGrade?: number | null;
  targetPrice?: number | null;
  targetCurrency?: string | null;
  notifyUnderpriced?: boolean;
  dropPct?: number | null;
}

export interface AlertItem {
  id: string;
  kind: 'watch' | 'hot_deal';
  title: string;
  body: string;
  data: {
    url?: string; imageUrl?: string | null; card?: string; setName?: string; grade?: string; marketplace?: string;
    diffPct?: number | null; demo?: boolean;
  };
  cardId: string | null;
  read: boolean;
  createdAt: string;
}

export interface AlertsResponse { unread: number; items: AlertItem[] }

export interface HotDealsResponse {
  locked: boolean;
  count: number;
  bestDiffPct?: number | null;
  items: (Listing & { foundAt: string })[];
}

export interface Me {
  user: { email: string | null; plan: 'free' | 'pro' | 'dealer'; displayCurrency: string; country: string };
  /** server switches: dealLabels is off until eBay allows rating its listings */
  features?: { dealLabels: boolean };
}

export interface HistoryPoint { date: string; market: number | null; lowestAsk: number | null }

export interface CardHistory {
  gradeKey: string;
  grades: string[];
  currency: string;
  days: number;
  points: HistoryPoint[];
  marketSource: { source: string; priceType: string } | null;
  averages: { trend: number | null; avg7: number | null; avg30: number | null } | null;
  demo: boolean;
}

export type CardCondition = 'nm' | 'lp' | 'played';

export interface CollectionItem {
  id: string;
  cardId: string;
  card: { name: string; number: string; setName: string; setOfficialCount: number | null; imageUrl: string | null };
  gradeKey: string;
  condition: CardCondition | null;
  quantity: number;
  purchasePrice: number | null;
  purchaseCurrency: string | null;
  unitValue: number | null;
  value: number | null;
  valueWeekAgo: number | null;
  valueSource: string | null;
  sellKeep: number | null;
  createdAt: string;
}

export interface CollectionResponse {
  summary: {
    currency: string; count: number; totalValue: number; weekChange: number | null; weekChangePct: number | null;
    unpriced: number; invested: number | null; limit: number | null;
  };
  items: CollectionItem[];
}

export interface CollectionInput {
  gradeKey?: string;
  condition?: CardCondition | null;
  quantity?: number;
  purchasePrice?: number | null;
  purchaseCurrency?: string | null;
}

export interface ScanCandidate extends CardSummary { score: number; numberMatch: boolean }

export interface ScanMatch {
  parsed: { number?: string; setTotal?: number; setCode?: string; names: string[] };
  candidates: ScanCandidate[];
  confident: boolean;
  /** best picture similarity (image match only) */
  similarity?: number;
  /** which matcher answered: by the picture, or by the text only (the picture match failed or took too long) */
  via?: 'image' | 'text';
  /** how long the answer took, ms (measured on the phone) */
  ms?: number;
  /** test mode: id of the picture the server kept for diagnosis (7 days) */
  debugId?: string;
  /** a card of a picture of several: where it is (corners as 0–1 of the picture) */
  quad?: { x: number; y: number }[];
}

export type ProductKind = 'booster_box' | 'etb' | 'booster_bundle' | 'booster_pack';

export interface Product {
  id: string;
  kind: ProductKind;
  name: string;
  setId: string;
  setName: string;
  series: string | null;
  releaseDate: string | null;
  logoUrl: string | null;
  symbolUrl: string | null;
  /** Cheapest stored buy-now offer incl. shipping, in the requested currency */
  lowestAsk?: number | null;
  listingCount?: number;
}

export interface ProductsResponse {
  currency: string;
  items: Product[];
}

export interface PriceCheckCard {
  id: string;
  name: string;
  number: string;
  setName: string;
  setOfficialCount: number | null;
  releaseDate: string | null;
  imageUrl: string | null;
}

export interface PriceCheckItem {
  card: PriceCheckCard;
  gradeKey: string;
  asked: { value: number; currency: string; display: number | null } | null;
  market: { value: number; currency: string; source: string; priceType: string; sampleSize: number | null } | null;
  verdict: { label: 'underpriced' | 'fair' | 'overpriced'; diffPct: number } | null;
  lowestAsk: {
    value: number; currency: string; url: string; marketplace?: string;
    price?: number; shipping?: number | null; vat?: number; duty?: number; vatRate?: number; askedDiffPct?: number | null;
  } | null;
  match: 'sure' | 'guess';
}

export interface PriceCheckResult {
  currency: string;
  fxDate: string | null;
  items: PriceCheckItem[];
  alternatives: PriceCheckCard[];
  prices: { value: number; currency: string; raw: string }[];
  language: string;
}

export interface PriceCheckInput {
  text: string;
  cardId?: string;
  gradeKey?: string;
  price?: { value: number; currency: string };
}
