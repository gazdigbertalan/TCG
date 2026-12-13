import type { CatalogCardBrief, CatalogCardDetail, CatalogPricePoint, CatalogSet } from '@tcg/core';

// ── Raw TCGdex shapes (only the fields we use) ──
export interface TcgdexSetBrief {
  id: string;
  name: string;
  logo?: string;
  symbol?: string;
  cardCount?: { total?: number; official?: number };
}
export interface TcgdexSet extends TcgdexSetBrief {
  releaseDate?: string;
  serie?: { id: string; name: string };
  abbreviation?: { official?: string };
  cards?: { id: string; localId: string; name: string; image?: string }[];
}
type CmPricing = Record<string, number | string | null | undefined> & { updated?: string; unit?: string; idProduct?: number };
type TpEntry = { productId?: number; lowPrice?: number | null; marketPrice?: number | null };
type TpPricing = { updated?: string; unit?: string } & Record<string, TpEntry | string | undefined>;
export interface TcgdexCard {
  id: string;
  localId: string;
  name: string;
  image?: string;
  category?: string;
  illustrator?: string;
  rarity?: string;
  hp?: number | string;
  types?: string[];
  attacks?: { name?: string }[];
  abilities?: { name?: string }[];
  set: { id: string; name: string };
  variants?: Record<string, boolean>;
  pricing?: { cardmarket?: CmPricing | null; tcgplayer?: TpPricing | null };
}

/** TCGdex image URLs need a quality + extension suffix. */
export const imageUrl = (base: string | undefined, quality: 'low' | 'high' = 'high') =>
  base ? `${base}/${quality}.webp` : null;
const assetUrl = (base: string | undefined) => (base ? `${base}.png` : null);

/** TCGdex series that are digital-only (Pokémon TCG Pocket). */
const DIGITAL_SERIES = new Set(['tcgp']);

export function mapSet(s: TcgdexSet | TcgdexSetBrief): CatalogSet {
  const full = s as TcgdexSet;
  return {
    sourceId: s.id,
    name: s.name,
    series: full.serie?.name ?? null,
    ptcgoCode: full.abbreviation?.official ?? null,
    officialCount: s.cardCount?.official ?? null,
    totalCount: s.cardCount?.total ?? null,
    releaseDate: full.releaseDate ?? null,
    logoUrl: assetUrl(s.logo),
    symbolUrl: assetUrl(s.symbol),
    digitalOnly: DIGITAL_SERIES.has(full.serie?.id ?? ''),
  };
}

export function mapSetCards(s: TcgdexSet): CatalogCardBrief[] {
  return (s.cards ?? []).map((c) => ({
    sourceId: c.id,
    setSourceId: s.id,
    name: c.name,
    number: c.localId,
    imageUrl: imageUrl(c.image),
  }));
}

const day = (iso: string | undefined) => (iso ? iso.slice(0, 10) : new Date().toISOString().slice(0, 10));
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

const TP_VARIANT: Record<string, string> = {
  normal: 'normal',
  holofoil: 'holo',
  'reverse-holofoil': 'reverse',
  '1st-edition': '1st-edition',
  '1st-edition-normal': '1st-edition',
  '1st-edition-holofoil': '1st-edition-holo',
  'unlimited-holofoil': 'holo',
  unlimited: 'normal',
};

export function mapPrices(c: TcgdexCard): CatalogPricePoint[] {
  const out: CatalogPricePoint[] = [];
  const variants = c.variants ?? {};
  // The card's "main" printing: holo-only cards (e.g. Base Set Charizard) are priced as holo.
  const primary = variants.normal === false && variants.holo ? 'holo' : 'normal';

  const cm = c.pricing?.cardmarket;
  if (cm) {
    const asOf = day(cm.updated);
    const currency = (cm.unit as string) || 'EUR';
    const push = (variant: string, suffix: string) => {
      for (const [field, priceType] of [['trend', 'trend'], ['avg30', 'avg30'], ['avg7', 'avg7'], ['low', 'low']] as const) {
        const v = cm[`${field}${suffix}`];
        if (positive(v)) out.push({ variant, source: 'cardmarket', priceType, value: v, currency, asOfDate: asOf });
      }
    };
    push(primary, '');
    // Cardmarket's "-holo" columns are the reverse-holo printing for cards that have one.
    if (variants.reverse) push('reverse', '-holo');
  }

  const tp = c.pricing?.tcgplayer;
  if (tp) {
    const asOf = day(tp.updated);
    const currency = tp.unit || 'USD';
    for (const [key, entry] of Object.entries(tp)) {
      if (!entry || typeof entry !== 'object') continue;
      const variant = TP_VARIANT[key] ?? key;
      if (positive(entry.marketPrice)) out.push({ variant, source: 'tcgplayer', priceType: 'market', value: entry.marketPrice, currency, asOfDate: asOf });
      if (positive(entry.lowPrice)) out.push({ variant, source: 'tcgplayer', priceType: 'low', value: entry.lowPrice, currency, asOfDate: asOf });
    }
  }
  return out;
}

export function mapCard(c: TcgdexCard): CatalogCardDetail {
  const externalIds: Record<string, string | number> = { tcgdex: c.id };
  const cmId = c.pricing?.cardmarket?.idProduct;
  if (cmId) externalIds.cardmarket = cmId;
  const tp = c.pricing?.tcgplayer;
  if (tp) {
    for (const v of Object.values(tp)) {
      if (v && typeof v === 'object' && v.productId) { externalIds.tcgplayer = v.productId; break; }
    }
  }
  return {
    sourceId: c.id,
    setSourceId: c.set.id,
    name: c.name,
    number: c.localId,
    imageUrl: imageUrl(c.image),
    rarity: c.rarity && c.rarity !== 'None' ? c.rarity : null,
    category: c.category ?? null,
    illustrator: c.illustrator ?? null,
    hp: c.hp != null && Number.isFinite(Number(c.hp)) ? Number(c.hp) : null,
    moves: [...(c.abilities ?? []), ...(c.attacks ?? [])].map((m) => m.name?.trim()).filter((n): n is string => !!n),
    types: (c.types ?? []).filter((t) => typeof t === 'string'),
    variants: c.variants ?? null,
    externalIds,
    prices: mapPrices(c),
  };
}
