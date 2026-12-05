import type { CatalogCardBrief, CatalogCardDetail, CatalogSet } from '@tcg/core';

/** A metadata catalog (cards, sets, images, optionally raw reference prices). */
export interface CatalogSource {
  readonly id: string; // 'tcgdex', 'pokemontcg'
  readonly game: string; // 'pokemon'
  listSets(): Promise<CatalogSet[]>;
  listSetCards(setSourceId: string): Promise<{ set: CatalogSet; cards: CatalogCardBrief[] }>;
  getCard(cardSourceId: string): Promise<CatalogCardDetail | null>;
}
