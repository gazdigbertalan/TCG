import { createHash } from 'node:crypto';
import Fastify from 'fastify';
import { afterAll, describe, expect, it } from 'vitest';
import { ebayDeletionRoutes } from './routes/ebay-deletion.js';

const app = Fastify();
await ebayDeletionRoutes(app);
afterAll(() => app.close());

describe('eBay account deletion endpoint', () => {
  it('answers the challenge with sha256(code + token + endpoint)', async () => {
    process.env.EBAY_VERIFICATION_TOKEN = 'test_token_0123456789abcdef0123456789';
    process.env.EBAY_DELETION_ENDPOINT = 'https://api.example.test/ebay/account-deletion';
    const res = await app.inject({ method: 'GET', url: '/ebay/account-deletion?challenge_code=abc123' });
    expect(res.statusCode).toBe(200);
    const want = createHash('sha256').update('abc123' + process.env.EBAY_VERIFICATION_TOKEN + process.env.EBAY_DELETION_ENDPOINT).digest('hex');
    expect(res.json()).toEqual({ challengeResponse: want });
  });
  it('acknowledges a notification', async () => {
    const res = await app.inject({ method: 'POST', url: '/ebay/account-deletion', payload: { metadata: { topic: 'MARKETPLACE_ACCOUNT_DELETION' }, notification: { data: { userId: 'x' } } } });
    expect(res.statusCode).toBe(204);
  });
});

describe('legal pages', () => {
  it('serves the privacy notice and terms in Hungarian and English', async () => {
    const { legalRoutes } = await import('./routes/legal.js');
    const a = Fastify();
    await legalRoutes(a);
    const hu = await a.inject({ url: '/privacy?lang=hu' });
    expect(hu.headers['content-type']).toContain('text/html');
    expect(hu.body).toContain('Adatvédelmi tájékoztató');
    expect((await a.inject({ url: '/terms', headers: { 'accept-language': 'en-GB' } })).body).toContain('third-party beneficiary');
    await a.close();
  });
});
