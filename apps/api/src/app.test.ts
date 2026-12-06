/**
 * Integration tests against a real Postgres (DATABASE_URL), seeded with a tiny catalog.
 * Run `pnpm db:migrate` first.
 */
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { card, cardSet, createDb, game, referencePrice, sql } from '@tcg/db';
import { buildApp } from './app.js';
import { listingsConfigFromEnv } from '@tcg/services';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });
const { db, pool } = createDb();
let app: Awaited<ReturnType<typeof buildApp>>;
const T = 'test:'; // catalog_key prefix so we never touch real data

beforeAll(async () => {
  app = await buildApp(db, { logger: false, listings: { ...listingsConfigFromEnv({}), maxAgeMinutes: 15 , maxPages: 1, scanMaxPages: 1, dailyCallLimit: 0} });
  await db.insert(game).values({ id: 'pokemon', name: 'Pokémon TCG' }).onConflictDoNothing();
  await db.execute(sql`delete from card_set where catalog_key like ${T + '%'}`);
  const [base] = await db.insert(cardSet).values({ gameId: 'pokemon', catalogKey: `${T}base1`, code: 'tbase1', name: 'Test Base', officialCount: 102, releaseDate: '1999-01-09' }).returning();
  const [mew] = await db.insert(cardSet).values({ gameId: 'pokemon', catalogKey: `${T}mew`, code: 'tmew', name: 'Test 151', officialCount: 165, releaseDate: '2023-09-22' }).returning();
  const cards = await db.insert(card).values([
    { gameId: 'pokemon', setId: base!.id, catalogKey: `${T}base1-4`, name: 'Qwertizard', nameNormalized: 'qwertizard', number: '4', numberNormalized: '4' },
    { gameId: 'pokemon', setId: base!.id, catalogKey: `${T}base1-58`, name: 'Qwertachu', nameNormalized: 'qwertachu', number: '58', numberNormalized: '58' },
    { gameId: 'pokemon', setId: mew!.id, catalogKey: `${T}mew-25`, name: 'Qwertachu', nameNormalized: 'qwertachu', number: '025', numberNormalized: '25' },
    { gameId: 'pokemon', setId: mew!.id, catalogKey: `${T}mew-6`, name: 'Qwertizard ex', nameNormalized: 'qwertizard ex', number: '006', numberNormalized: '6' },
  ]).returning();
  await db.insert(referencePrice).values({ cardId: cards[0]!.id, source: 'cardmarket', priceType: 'trend', value: '350.00', currency: 'EUR', asOfDate: '2026-12-01' });
});

afterAll(async () => {
  await db.execute(sql`delete from card_set where catalog_key like ${T + '%'}`);
  await db.execute(sql`delete from waitlist where email like '%@example.test'`);
  await app.close();
  await pool.end();
});

const search = async (q: string) => {
  const res = await app.inject({ url: `/v1/cards/search?q=${encodeURIComponent(q)}&limit=50` });
  expect(res.statusCode).toBe(200);
  return (res.json().items as { name: string; number: string; set: { name: string } }[]).filter((i) => i.set.name.startsWith('Test'));
};

describe('GET /v1/cards/search', () => {
  it('finds all matching cards, newest set first', async () => {
    const items = await search('Qwertachu');
    expect(items.map((i) => `${i.set.name}#${i.number}`).slice(0, 2)).toEqual(['Test 151#025', 'Test Base#58']);
  });

  it('ranks the exact number/set-size match first', async () => {
    const items = await search('qwertizard 4/102');
    expect(items[0]).toMatchObject({ name: 'Qwertizard', number: '4', set: { name: 'Test Base' } });
  });

  it('tolerates typos', async () => {
    const items = await search('qwertzard');
    expect(items.some((i) => i.name === 'Qwertizard')).toBe(true);
  });

  it('returns the cardmarket price hint', async () => {
    const res = await app.inject({ url: '/v1/cards/search?q=qwertizard%204/102' });
    const first = res.json().items.find((i: { set: { name: string } }) => i.set.name === 'Test Base');
    expect(first.priceHint).toEqual({ value: 350, currency: 'EUR', source: 'cardmarket' });
  });

  it('validates input', async () => {
    const res = await app.inject({ url: '/v1/cards/search?q=' });
    expect(res.statusCode).toBe(400);
  });
});

describe('GET /v1/cards/:id', () => {
  it('returns details with reference prices, 404 for unknown', async () => {
    const [first] = (await search('qwertizard 4/102')) as unknown as { id: string }[];
    const res = await app.inject({ url: `/v1/cards/${first!.id}` });
    expect(res.statusCode).toBe(200);
    expect(res.json().referencePrices).toHaveLength(1);
    const missing = await app.inject({ url: '/v1/cards/00000000-0000-4000-8000-000000000000' });
    expect(missing.statusCode).toBe(404);
  });
});

describe('listing routes', () => {
  it('validates filters and 404s unknown cards', async () => {
    const bad = await app.inject({ url: '/v1/cards/00000000-0000-4000-8000-000000000000/listings?graders=XYZ' });
    expect(bad.statusCode).toBe(400);
    const missing = await app.inject({ url: '/v1/cards/00000000-0000-4000-8000-000000000000/listings' });
    expect(missing.statusCode).toBe(404);
  });

  it('returns demo listings for a seeded card without eBay keys', async () => {
    const [first] = (await search('qwertizard 4/102')) as unknown as { id: string }[];
    const res = await app.inject({ url: `/v1/cards/${first!.id}/listings?currency=HUF&refresh=force` });
    expect(res.statusCode).toBe(200);
    // the demo source generates listings for any numbered card
    const body = res.json();
    expect(body).toMatchObject({ source: 'ebay-demo', demo: true, currency: 'HUF' });
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.items.every((l: { demo: boolean; card: { id: string } }) => l.demo && l.card.id === first!.id)).toBe(true);
  });

  it('lists the marketplaces', async () => {
    const res = await app.inject({ url: '/v1/marketplaces' });
    expect(res.json().items.map((m: { id: string }) => m.id)).toEqual(['ebay_de', 'ebay_es', 'ebay_fr', 'ebay_gb', 'ebay_it', 'ebay_nl', 'ebay_us']);
  });
});

describe('POST /v1/waitlist', () => {
  it('accepts an email and is idempotent', async () => {
    for (let i = 0; i < 2; i++) {
      const res = await app.inject({ method: 'POST', url: '/v1/waitlist', payload: { email: 'Fan@Example.test', planInterest: 'pro' } });
      expect(res.statusCode).toBe(201);
    }
    const bad = await app.inject({ method: 'POST', url: '/v1/waitlist', payload: { email: 'nope' } });
    expect(bad.statusCode).toBe(400);
  });
});
