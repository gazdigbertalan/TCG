import { createDb, sql } from '@tcg/db';
import { config } from 'dotenv';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { issuerFromPublishableKey, testAuthConfig } from './auth.js';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });
const { db, pool } = createDb();
const ISSUER = 'https://example-app-12.clerk.accounts.dev';
let app: Awaited<ReturnType<typeof buildApp>>;
let sign: (claims: Record<string, unknown>, opts?: { issuer?: string; exp?: string }) => Promise<string>;
let otherKeySign: typeof sign;

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const other = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' };
  const mk = (key: CryptoKey) => (claims: Record<string, unknown>, o: { issuer?: string; exp?: string } = {}) =>
    new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(o.issuer ?? ISSUER)
      .setIssuedAt().setExpirationTime(o.exp ?? '1m').sign(key);
  sign = mk(privateKey);
  otherKeySign = mk(other.privateKey);
  app = await buildApp(db, { logger: false, auth: testAuthConfig(ISSUER, { keys: [jwk] }) });
});
afterAll(async () => {
  await db.execute(sql`delete from app_user where auth_subject like 'user_test_%'`);
  await app.close();
  await pool.end();
});

const me = (token?: string) => app.inject({ url: '/v1/me', headers: token ? { authorization: `Bearer ${token}` } : {} });

describe('issuerFromPublishableKey', () => {
  it('decodes the Frontend API host', () => {
    const pk = `pk_test_${Buffer.from('direct-troll-7617.clerk.accounts.dev$').toString('base64')}`;
    expect(issuerFromPublishableKey(pk)).toBe('https://direct-troll-7617.clerk.accounts.dev');
    expect(issuerFromPublishableKey('nope')).toBeNull();
  });
});

describe('GET/PATCH /v1/me', () => {
  it('rejects missing, forged, expired and foreign tokens', async () => {
    expect((await me()).statusCode).toBe(401);
    expect((await me('garbage')).statusCode).toBe(401);
    expect((await me(await otherKeySign({ sub: 'user_test_1' }))).statusCode).toBe(401);
    expect((await me(await sign({ sub: 'user_test_1' }, { issuer: 'https://evil.example' }))).statusCode).toBe(401);
    expect((await me(await sign({ sub: 'user_test_1' }, { exp: '-1m' }))).statusCode).toBe(401);
  });

  it('creates the user on first call and returns the same user after', async () => {
    const t = await sign({ sub: 'user_test_1', email: 'fan@example.test' });
    const a = await me(t);
    expect(a.statusCode).toBe(200);
    expect(a.json().user).toMatchObject({ authSubject: 'user_test_1', email: 'fan@example.test', plan: 'free', displayCurrency: 'EUR', country: 'HU' });
    const b = await me(await sign({ sub: 'user_test_1' }));
    expect(b.json().user.id).toBe(a.json().user.id);
    expect(b.json().user.email).toBe('fan@example.test'); // kept when the claim is missing
  });

  it('updates preferences', async () => {
    const t = await sign({ sub: 'user_test_2' });
    const res = await app.inject({ method: 'PATCH', url: '/v1/me', headers: { authorization: `Bearer ${t}` }, payload: { displayCurrency: 'HUF' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.displayCurrency).toBe('HUF');
    const bad = await app.inject({ method: 'PATCH', url: '/v1/me', headers: { authorization: `Bearer ${t}` }, payload: { plan: 'dealer' } });
    expect(bad.statusCode).toBe(400); // plan can't be self-assigned
  });

  it('deletes the account and its data', async () => {
    const t = await sign({ sub: 'user_test_delete' });
    const first = (await me(t)).json().user.id;
    const del = await app.inject({ method: 'DELETE', url: '/v1/me', headers: { authorization: `Bearer ${t}` } });
    expect(del.json()).toEqual({ deleted: true });
    expect((await db.execute(sql`select 1 from app_user where auth_subject = 'user_test_delete'`)).rows).toHaveLength(0);
    // signing in again starts a fresh account
    expect((await me(t)).json().user.id).not.toBe(first);
  });
});
