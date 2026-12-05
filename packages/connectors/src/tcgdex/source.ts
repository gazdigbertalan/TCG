import type { CatalogCardDetail, CatalogSet } from '@tcg/core';
import { fetchJson } from '../http.js';
import type { CatalogSource } from '../types.js';
import { mapCard, mapSet, mapSetCards, type TcgdexCard, type TcgdexSet, type TcgdexSetBrief } from './mapper.js';

export class TcgdexCatalogSource implements CatalogSource {
  readonly id = 'tcgdex';
  readonly game = 'pokemon';
  private base: string;

  constructor(opts: { lang?: string; baseUrl?: string } = {}) {
    this.base = `${opts.baseUrl ?? 'https://api.tcgdex.net/v2'}/${opts.lang ?? 'en'}`;
  }

  async listSets(): Promise<CatalogSet[]> {
    const sets = await fetchJson<TcgdexSetBrief[]>(`${this.base}/sets`);
    return (sets ?? []).map(mapSet);
  }

  async listSetCards(setSourceId: string) {
    const s = await fetchJson<TcgdexSet>(`${this.base}/sets/${encodeURIComponent(setSourceId)}`);
    if (!s) throw new Error(`TCGdex set not found: ${setSourceId}`);
    return { set: mapSet(s), cards: mapSetCards(s) };
  }

  async getCard(cardSourceId: string): Promise<CatalogCardDetail | null> {
    const c = await fetchJson<TcgdexCard>(`${this.base}/cards/${encodeURIComponent(cardSourceId)}`);
    return c ? mapCard(c) : null;
  }
}
