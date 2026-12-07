import { card, cardSet, createDb, game, listing, marketplace, sql } from '@tcg/db';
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
let listingId = '';

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' };
  token = await new SignJWT({}).setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(ISSUER).setSubject('user_reptest_tester').setIssuedAt().setExpirationTime('5m').sign(privateKey);
  app = await buildApp(db, { logger: false, auth: testAuthConfig(ISSUER, { keys: [jwk] }) });
  await db.execute(sql`delete from listing where external_id = 'rep-test-1'`);
  await db.execute(sql`delete from card_set where catalog_key like 'rep-test:%'`);
  await db.insert(game).values({ id: 'pokemon', name: 'Pokémon TCG' }).onConflictDoNothing();
  await db.insert(marketplace).values({ id: 'ebay_de', name: 'eBay DE', baseCurrency: 'EUR', country: 'DE' }).onConflictDoNothing();
  const [s] = await db.insert(cardSet).values({ gameId: 'pokemon', catalogKey: 'rep-test:a', code: 'rta', name: 'Report Set', officialCount: 102 }).returning();
  const [c] = await db.insert(card).values({ gameId: 'pokemon', setId: s!.id, catalogKey: 'rep-test:a-4', name: 'Reportmon', nameNormalized: 'reportmon', number: '4', numberNormalized: '4' }).returning();
  const [l] = await db.insert(listing).values({
    marketplaceId: 'ebay_de', externalId: 'rep-test-1', cardId: c!.id, title: 'Reportmon 4/102 Shadowless Holo PSA 8', url: 'https://example.test/1',
    gradeKey: 'PSA:8', price: '100', currency: 'EUR',
  }).returning();
  listingId = l!.id;
});

afterAll(async () => {
  await db.execute(sql`delete from app_user where auth_subject = 'user_reptest_tester'`);
  await db.execute(sql`delete from listing where external_id = 'rep-test-1'`);
  await db.execute(sql`delete from card_set where catalog_key like 'rep-test:%'`);
  await app.close();
  await pool.end();
});

const post = (id: string, body: object, auth = true) => app.inject({
  method: 'POST', url: `/v1/listings/${id}/report`, payload: body, headers: auth ? { authorization: `Bearer ${token}` } : {},
});

describe('POST /v1/listings/:id/report', () => {
  it('needs a signed-in user', async () => {
    expect((await post(listingId, { reason: 'wrong_card' }, false)).statusCode).toBe(401);
  });

  it('stores what the listing was shown as; one report per user and listing', async () => {
    expect((await post(listingId, { reason: 'wrong_card' })).statusCode).toBe(201);
    expect((await post(listingId, { reason: 'wrong_printing' })).statusCode).toBe(201);
    const rows = await db.execute<{ reason: string; grade_key: string; printing: string; title: string }>(sql`
      select reason, grade_key, printing, title from match_report where listing_id = ${listingId}`);
    expect(rows.rows).toEqual([{ reason: 'wrong_printing', grade_key: 'PSA:8', printing: 'shadowless', title: 'Reportmon 4/102 Shadowless Holo PSA 8' }]);
  });

  it('rejects unknown reasons and listings', async () => {
    expect((await post(listingId, { reason: 'ugly' })).statusCode).toBe(400);
    expect((await post('00000000-0000-0000-0000-000000000000', { reason: 'wrong_card' })).statusCode).toBe(404);
  });
});
