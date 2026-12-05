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
