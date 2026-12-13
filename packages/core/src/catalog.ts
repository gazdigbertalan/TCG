/** Normalised shapes every catalog source maps into. */
export interface CatalogSet {
  sourceId: string;
  name: string;
  series?: string | null;
  ptcgoCode?: string | null;
  officialCount?: number | null;
  totalCount?: number | null;
  releaseDate?: string | null; // YYYY-MM-DD
  logoUrl?: string | null;
  symbolUrl?: string | null;
  /** Digital-only product (e.g. TCG Pocket): never synced, no physical listings exist */
  digitalOnly?: boolean;
}

export interface CatalogCardBrief {
  sourceId: string;
  setSourceId: string;
  name: string;
  number: string;
  imageUrl?: string | null;
}

export interface CatalogPricePoint {
  variant: string; // normal | holo | reverse | 1st-edition | ...
  source: 'cardmarket' | 'tcgplayer';
  priceType: 'trend' | 'avg30' | 'avg7' | 'market' | 'low';
  value: number;
  currency: string;
  asOfDate: string; // YYYY-MM-DD
}

export interface CatalogCardDetail extends CatalogCardBrief {
  rarity?: string | null;
  category?: string | null;
  illustrator?: string | null;
  /** printed HP (Pokémon cards) */
  hp?: number | null;
  /** ability and attack names, as printed: the scanner matches the text read off a card against them */
  moves?: string[] | null;
  /** energy types printed on the card (Pokémon only) */
  types?: string[] | null;
  variants?: Record<string, boolean> | null;
  externalIds: Record<string, string | number>;
  prices: CatalogPricePoint[];
}
