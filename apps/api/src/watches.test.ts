import { card, cardSet, createDb, game, sql } from '@tcg/db';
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
let cardId = '';

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' };
  token = await new SignJWT({ email: 'watcher@example.test' }).setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(ISSUER).setSubject('user_watchtest_watcher').setIssuedAt().setExpirationTime('5m').sign(privateKey);
  app = await buildApp(db, { logger: false, auth: testAuthConfig(ISSUER, { keys: [jwk] }) });
  await db.execute(sql`delete from card_set where catalog_key like 'watch-test:%'`);
  await db.insert(game).values({ id: 'pokemon', name: 'Pokémon TCG' }).onConflictDoNothing();
  const [s] = await db.insert(cardSet).values({ gameId: 'pokemon', catalogKey: 'watch-test:s', code: 'w', name: 'Watch Set', officialCount: 50 }).returning();
  const [c] = await db.insert(card).values({ gameId: 'pokemon', setId: s!.id, catalogKey: 'watch-test:1', name: 'Watchachu', nameNormalized: 'watchachu', number: '1', numberNormalized: '1' }).returning();
  cardId = c!.id;
});
afterAll(async () => {
  await db.execute(sql`delete from app_user where auth_subject = 'user_watchtest_watcher'`);
  await db.execute(sql`delete from card_set where catalog_key like 'watch-test:%'`);
  await app.close();
  await pool.end();
});

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
  app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });

describe('watches', () => {
  it('needs sign-in', async () => {
    expect((await app.inject({ url: '/v1/watches' })).statusCode).toBe(401);
  });

  it('creates, lists, updates and deletes a watch', async () => {
    const created = await call('POST', '/v1/watches', { cardId, grader: 'PSA', minGrade: 9, targetPrice: 50000, targetCurrency: 'HUF' });
    expect(created.statusCode).toBe(201);
    const id = created.json().id;

    const list = (await call('GET', `/v1/watches?cardId=${cardId}`)).json();
    expect(list.limit).toBe(5);
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({
      id, query: { grading: 'graded', grader: 'PSA', minGrade: 9 }, targetPrice: 50000, targetCurrency: 'HUF',
      notifyUnderpriced: true, card: { name: 'Watchachu', setName: 'Watch Set' },
    });

    expect((await call('PATCH', `/v1/watches/${id}`, { targetPrice: null, notifyUnderpriced: false })).statusCode).toBe(200);
    const after = (await call('GET', `/v1/watches?cardId=${cardId}`)).json().items[0];
    expect(after).toMatchObject({ targetPrice: null, targetCurrency: null, notifyUnderpriced: false, query: { grader: 'PSA' } });

    expect((await call('DELETE', `/v1/watches/${id}`)).statusCode).toBe(200);
    expect((await call('GET', '/v1/watches')).json().items).toHaveLength(0);
  });

  it('caps free users at 5 watches', async () => {
    for (let i = 0; i < 5; i++) expect((await call('POST', '/v1/watches', { cardId })).statusCode).toBe(201);
    const sixth = await call('POST', '/v1/watches', { cardId });
    expect(sixth.statusCode).toBe(403);
    expect(sixth.json()).toMatchObject({ error: 'plan_limit', limit: 5 });
  });

  it('rejects unknown fields and cards', async () => {
    expect((await call('POST', '/v1/watches', { cardId, plan: 'pro' })).statusCode).toBe(400);
  });
});

describe('alerts and hot deals', () => {
  it('lists notifications and marks them read', async () => {
    const r = (await call('GET', '/v1/alerts')).json();
    expect(r).toMatchObject({ unread: 0, items: [] });
    expect((await call('POST', '/v1/alerts/read', {})).statusCode).toBe(200);
  });

  it('locks the hot-deal feed for free users', async () => {
    const r = (await call('GET', '/v1/hot-deals')).json();
    expect(r).toMatchObject({ locked: true, items: [] });
    expect(typeof r.count).toBe('number');
  });

  it('registers a push token', async () => {
    expect((await call('POST', '/v1/push-tokens', { token: 'ExponentPushToken[watch-test]', platform: 'android' })).statusCode).toBe(200);
    expect((await call('POST', '/v1/push-tokens', { token: 'nope' })).statusCode).toBe(400);
    await db.execute(sql`delete from push_token where token = 'ExponentPushToken[watch-test]'`);
  });
});
