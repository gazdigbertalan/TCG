/** Integration test: catalog sync + enrichment against real Postgres with a fake source. */
import type { CatalogCardDetail, CatalogSet } from '@tcg/core';
import type { CatalogSource } from '@tcg/connectors';
import { createDb, sql } from '@tcg/db';
import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import '../env.js';
import { enrichCards, imageFallback, syncSets } from './catalog.js';

const { db, pool } = createDb();
const log = pino({ level: 'silent' });

const set: CatalogSet = { sourceId: 'set1', name: 'Fake Set', officialCount: 2, releaseDate: '2026-01-01' };
const fake: CatalogSource = {
  id: 'faketest',
  game: 'pokemon',
  listSets: async () => [set],
  listSetCards: async () => ({
    set,
    cards: [
      { sourceId: 'set1-001', setSourceId: 'set1', name: 'Pikachü', number: '001' },
      { sourceId: 'set1-002', setSourceId: 'set1', name: 'Raichu', number: '002' },
    ],
  }),
  getCard: async (id): Promise<CatalogCardDetail | null> => id === 'set1-002' ? null : {
    sourceId: id, setSourceId: 'set1', name: 'Pikachü', number: '001', rarity: 'Rare',
    variants: { normal: true, reverse: true }, externalIds: { cardmarket: 123 },
    prices: [
      { variant: 'normal', source: 'cardmarket', priceType: 'trend', value: 1.5, currency: 'EUR', asOfDate: '2026-12-01' },
      { variant: 'reverse', source: 'tcgplayer', priceType: 'market', value: 2.25, currency: 'USD', asOfDate: '2026-12-01' },
    ],
  },
};

const cleanup = () => db.execute(sql`delete from card_set where catalog_key like 'faketest:%'`);
beforeAll(cleanup);
afterAll(async () => { await cleanup(); await pool.end(); });

describe('catalog sync', () => {
  it('upserts sets and cards idempotently', async () => {
    await syncSets(db, fake, log);
    await syncSets(db, fake, log);
    const rows = await db.execute<{ name_normalized: string; number_normalized: string }>(
      sql`select name_normalized, number_normalized from card where catalog_key like 'faketest:%' order by number`);
    expect(rows.rows).toEqual([
      { name_normalized: 'pikachu', number_normalized: '1' },
      { name_normalized: 'raichu', number_normalized: '2' },
    ]);
  });

  it('enriches cards with details and raw reference prices', async () => {
    const r = await enrichCards(db, fake, log, { limit: 10 });
    expect(r).toMatchObject({ requested: 2, ok: 1, missing: 1, failed: 0 });
    const c = await db.execute<{ rarity: string; external_ids: Record<string, unknown>; n: number }>(sql`
      select c.rarity, c.external_ids, (select count(*)::int from reference_price rp where rp.card_id = c.id) as n
      from card c where c.catalog_key = 'faketest:set1-001'`);
    // the TCGplayer price only: Cardmarket prices come from Cardmarket's own price guide (jobs/cardmarket.ts)
    expect(c.rows[0]).toMatchObject({ rarity: 'Rare', n: 1, external_ids: { faketest: 'set1-001', cardmarket: 123 } });
    // already enriched → nothing left to do
    expect((await enrichCards(db, fake, log, { limit: 10 })).requested).toBe(0);
  });
});

describe('imageFallback', () => {
  it('fills in pictures the catalog source lacks', () => {
    expect(imageFallback('svp-208')).toContain('SVP_208');
    expect(imageFallback('mep-024')).toBe('https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/MEP/MEP_024_R_EN_LG.png');
    expect(imageFallback('mep-093')).toBeNull();
    expect(imageFallback('mep-Museum')).toBeNull();
    expect(imageFallback('sm7.5-21')).toBe('https://images.pokemontcg.io/sm75/21_hires.png');
    expect(imageFallback('sv08-057')).toBeNull();
  });
});
