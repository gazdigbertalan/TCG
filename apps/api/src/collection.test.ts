import { card, cardSet, createDb, game, referencePrice, sql } from '@tcg/db';
import { config } from 'dotenv';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { testAuthConfig } from './auth.js';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });
const { db, pool } = createDb();
const ISSUER = 'https://example-app-12.clerk.accounts.dev';
let app: Awaited<ReturnType<typeof buildApp>>;
let token = '';
const ids: Record<string, string> = {};
let today = '';
const daysAgo = (n: number) => new Date(new Date(`${today}T00:00:00Z`).getTime() - n * 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' };
  token = await new SignJWT({ email: 'collector@example.test' }).setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(ISSUER).setSubject('user_coltest_collector').setIssuedAt().setExpirationTime('5m').sign(privateKey);
  app = await buildApp(db, { logger: false, auth: testAuthConfig(ISSUER, { keys: [jwk] }) });
  today = String((await db.execute<{ d: string }>(sql`select current_date::text as d`)).rows[0]!.d);
  await db.execute(sql`delete from card_set where catalog_key like 'col-test:%'`);
  await db.insert(game).values({ id: 'pokemon', name: 'Pokémon TCG' }).onConflictDoNothing();
  const [a, b] = await db.insert(cardSet).values([
    { gameId: 'pokemon', catalogKey: 'col-test:a', code: 'cta', name: 'Scan Set A', ptcgoCode: 'QQA', officialCount: 198 },
    { gameId: 'pokemon', catalogKey: 'col-test:b', code: 'ctb', name: 'Scan Set B', ptcgoCode: 'QQB', officialCount: 91 },
  ]).returning();
  const cards = await db.insert(card).values([
    // same number in two sets: the name and the set size decide
    { gameId: 'pokemon', setId: a!.id, catalogKey: 'col-test:a-63', name: 'Zorbachu ex', nameNormalized: 'zorbachu ex', number: '063', numberNormalized: '63' },
    { gameId: 'pokemon', setId: b!.id, catalogKey: 'col-test:b-63', name: 'Quillmora', nameNormalized: 'quillmora', number: '063', numberNormalized: '63' },
    { gameId: 'pokemon', setId: b!.id, catalogKey: 'col-test:b-12', name: 'Zorbachu', nameNormalized: 'zorbachu', number: '012', numberNormalized: '12' },
  ]).returning();
  ids.ex = cards[0]!.id; ids.quill = cards[1]!.id; ids.plain = cards[2]!.id;
  const ref = (cardId: string, gradeKey: string, source: string, priceType: string, value: string, asOfDate: string) =>
    ({ cardId, variant: 'normal', gradeKey, source, priceType, value, currency: 'EUR', asOfDate });
  await db.insert(referencePrice).values([
    ref(ids.ex!, 'raw', 'cardmarket', 'trend', '80', daysAgo(10)),
    ref(ids.ex!, 'raw', 'cardmarket', 'trend', '100', today),
    ref(ids.ex!, 'PSA:10', 'pricecharting', 'sold_median', '400', today),
  ]);
});
afterAll(async () => {
  await db.execute(sql`delete from app_user where auth_subject = 'user_coltest_collector'`);
  await db.execute(sql`delete from card_set where catalog_key like 'col-test:%'`);
  await app.close();
  await pool.end();
});

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
  app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });

describe('scan', () => {
  it('matches the OCR text of a photo to the right card, confidently', async () => {
    const r = await app.inject({ method: 'POST', url: '/v1/scan/match', payload: { lines: ['BASIC', 'Zorbachu ex', 'HP 200', 'Illus. Someone', 'G QQA EN 063/198'] } });
    expect(r.statusCode).toBe(200);
    const body = r.json();
    expect(body.parsed).toMatchObject({ number: '63', setTotal: 198, setCode: 'QQA' });
    expect(body.candidates[0]).toMatchObject({ id: ids.ex, name: 'Zorbachu ex', numberMatch: true });
    expect(body.candidates.map((c: { id: string }) => c.id)).not.toContain(ids.quill);
    expect(body.confident).toBe(true);
  });

  it('a name without a readable number offers candidates but asks', async () => {
    const body = (await app.inject({ method: 'POST', url: '/v1/scan/match', payload: { lines: ['Zorbachu'] } })).json();
    expect(body.candidates.map((c: { id: string }) => c.id).slice(0, 2).sort()).toEqual([ids.ex, ids.plain].sort());
    expect(body.confident).toBe(false);
  });

  it('rejects an empty body', async () => {
    expect((await app.inject({ method: 'POST', url: '/v1/scan/match', payload: { lines: [] } })).statusCode).toBe(400);
  });

  it('re-ranks one binder card\'s picture guesses by the text read off it', async () => {
    // the picture put the plain card first; the read name and number are the ex's
    const r = await app.inject({ method: 'POST', url: '/v1/scan/rerank', payload: { ids: [ids.plain, ids.ex], lines: ['Zorbachu ex', 'HP 200', '063/198'] } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ order: [ids.ex, ids.plain], changed: true });
    // nothing readable: the picture order stays
    const same = (await app.inject({ method: 'POST', url: '/v1/scan/rerank', payload: { ids: [ids.plain, ids.ex], lines: ['~~'] } })).json();
    expect(same).toMatchObject({ order: [ids.plain, ids.ex], changed: false });
  });
});

describe('collection', () => {
  it('needs sign-in', async () => {
    expect((await app.inject({ url: '/v1/collection' })).statusCode).toBe(401);
  });

  it('adds cards, merges the same copy, values them and shows the weekly change', async () => {
    expect((await call('POST', '/v1/collection', { cardId: ids.ex, condition: 'nm', quantity: 1, purchasePrice: 60, purchaseCurrency: 'EUR' })).statusCode).toBe(201);
    expect((await call('POST', '/v1/collection', { cardId: ids.ex, condition: 'nm' })).statusCode).toBe(201); // merged: 2 copies
    expect((await call('POST', '/v1/collection', { cardId: ids.ex, condition: 'played' })).statusCode).toBe(201);
    expect((await call('POST', '/v1/collection', { cardId: ids.ex, gradeKey: 'PSA:10', condition: 'lp' })).statusCode).toBe(201);
    expect((await call('POST', '/v1/collection', { cardId: ids.quill })).statusCode).toBe(201); // no price known

    const c = (await call('GET', '/v1/collection?currency=EUR')).json();
    const byKey = Object.fromEntries(c.items.map((i: { cardId: string; gradeKey: string; condition: string | null }) => [`${i.cardId}|${i.gradeKey}|${i.condition}`, i]));
    expect(byKey[`${ids.ex}|raw|nm`]).toMatchObject({ quantity: 2, unitValue: 100, value: 200, valueWeekAgo: 160, sellKeep: 87, valueSource: 'cardmarket', purchasePrice: 60 });
    expect(byKey[`${ids.ex}|raw|played`]).toMatchObject({ unitValue: 50, valueWeekAgo: 40 });
    // slabs have no condition; the grade's own reference prices them
    expect(byKey[`${ids.ex}|PSA:10|null`]).toMatchObject({ unitValue: 400, valueWeekAgo: null });
    expect(byKey[`${ids.quill}|raw|nm`]).toMatchObject({ unitValue: null, value: null });
    expect(c.summary).toMatchObject({
      currency: 'EUR', count: 5, totalValue: 650, weekChange: 50, weekChangePct: 25, unpriced: 1, invested: 120, limit: 50,
    });
  });

  it('edits and deletes an item; a condition clash is a 409', async () => {
    const items = (await call('GET', '/v1/collection')).json().items as { id: string; condition: string | null; gradeKey: string }[];
    const played = items.find((i) => i.condition === 'played')!;
    expect((await call('PATCH', `/v1/collection/${played.id}`, { quantity: 3, condition: 'lp' })).statusCode).toBe(200);
    expect((await call('PATCH', `/v1/collection/${played.id}`, { condition: 'nm' })).statusCode).toBe(409);
    const after = (await call('GET', '/v1/collection?currency=EUR')).json().items.find((i: { id: string }) => i.id === played.id);
    expect(after).toMatchObject({ quantity: 3, condition: 'lp', unitValue: 80 });
    expect((await call('DELETE', `/v1/collection/${played.id}`)).statusCode).toBe(200);
    expect((await call('DELETE', `/v1/collection/${played.id}`)).statusCode).toBe(404);
  });

  it('the free plan holds 50 copies', async () => {
    const r = await call('POST', '/v1/collection', { cardId: ids.plain, quantity: 60 });
    expect(r.statusCode).toBe(403);
    expect(r.json()).toEqual({ error: 'plan_limit', limit: 50 });
    expect((await call('POST', '/v1/collection', { cardId: ids.plain, quantity: 46 })).statusCode).toBe(201);
  });
});
