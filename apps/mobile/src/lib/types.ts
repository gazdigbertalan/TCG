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
  demo: boolean;
  card: { id: string; name: string; number: string; setName: string; setOfficialCount: number | null; imageUrl: string | null };
  converted: { currency: string; price: number; shipping: number | null; total: number | null } | null;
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
}
