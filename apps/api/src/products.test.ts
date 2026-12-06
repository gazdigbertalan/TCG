import { cardSet, createDb, game, sql } from '@tcg/db';
import { syncProducts } from '@tcg/services';
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });
const { db, pool } = createDb();
let app: Awaited<ReturnType<typeof buildApp>>;

const cleanup = async () => {
  await db.execute(sql`delete from listing where product_id in (select p.id from product p join card_set s on s.id = p.set_id where s.catalog_key like 'prod-test:%')`);
  await db.execute(sql`delete from card_set where catalog_key like 'prod-test:%'`);
  // the fetch cache would skip the next run's marketplace call
  await db.execute(sql`delete from listing_fetch where query ilike '%prodtest%'`);
};

beforeAll(async () => {
  app = await buildApp(db, { logger: false });
  await cleanup();
  await db.insert(game).values({ id: 'pokemon', name: 'Pokémon TCG' }).onConflictDoNothing();
  await db.insert(cardSet).values({ gameId: 'pokemon', catalogKey: 'prod-test:sv97', code: 'sv97', name: 'Prodtest Sparks', series: 'Scarlet & Violet', releaseDate: '2099-02-01' });
  await syncProducts(db);
});

afterAll(async () => {
  await cleanup();
  await app.close();
  await pool.end();
});

describe('sealed product routes', () => {
  it('lists a main set\'s four products and filters by words and kind', async () => {
    const all = (await app.inject({ url: '/v1/products?q=prodtest' })).json();
    expect(all.items.map((p: { kind: string }) => p.kind)).toEqual(['booster_box', 'etb', 'booster_bundle', 'booster_pack']);
    const etb = (await app.inject({ url: '/v1/products?q=prodtest%20etb' })).json();
    expect(etb.items).toHaveLength(1);
    expect(etb.items[0].name).toBe('Prodtest Sparks Elite Trainer Box');
    const boxes = (await app.inject({ url: '/v1/products?q=prodtest&kind=booster_box' })).json();
    expect(boxes.items).toHaveLength(1);
  });

  it('fetches demo listings without decoys and shows the lowest ask in the list', async () => {
    const box = (await app.inject({ url: '/v1/products?q=prodtest&kind=booster_box' })).json().items[0];
    const res = await app.inject({ url: `/v1/products/${box.id}/listings?currency=HUF&country=HU` });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.demo).toBe(true);
    expect(body.items.length).toBeGreaterThan(2);
    for (const v of body.items) {
      expect(v.title).not.toMatch(/EMPTY|2x/i);
      expect(v.product).toMatchObject({ id: box.id, kind: 'booster_box' });
      expect(v.converted.currency).toBe('HUF');
      expect(typeof v.hotDeal).toBe('boolean');
    }
    // a median of asks names its listings, and they are among the ones returned
    const rated = body.items.find((v: { deal: { reference: { priceType: string } } | null }) => v.deal?.reference.priceType === 'ask_median');
    expect(rated).toBeTruthy();
    const ids = new Set(body.items.map((v: { id: string }) => v.id));
    expect(rated.deal.reference.sampleIds).toHaveLength(rated.deal.reference.sampleSize);
    for (const id of rated.deal.reference.sampleIds) expect(ids.has(id)).toBe(true);
    const list = (await app.inject({ url: '/v1/products?q=prodtest&kind=booster_box&currency=HUF' })).json();
    expect(list.items[0].listingCount).toBeGreaterThan(0);
    expect(list.items[0].lowestAsk).toBeGreaterThan(1000);
  });

  it('404s an unknown product', async () => {
    expect((await app.inject({ url: '/v1/products/00000000-0000-4000-8000-000000000000/listings' })).statusCode).toBe(404);
  });
});
