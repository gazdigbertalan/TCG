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
