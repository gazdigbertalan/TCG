import { createDb } from '@tcg/db';
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });
const { db, pool } = createDb();
let app: Awaited<ReturnType<typeof buildApp>>;

beforeAll(async () => { app = await buildApp(db, { logger: false }); });
afterAll(async () => { await app.close(); await pool.end(); });

describe('POST /v1/price-check', () => {
  it('needs a post or a card', async () => {
    expect((await app.inject({ method: 'POST', url: '/v1/price-check', payload: { text: '  ' } })).statusCode).toBe(400);
  });

  it('reads the prices of a post even when no card is recognised', async () => {
    const res = await app.inject({ method: 'POST', url: '/v1/price-check', payload: { text: 'Zzzyxx Qwerty 999/998 - 12 500 Ft', currency: 'HUF' } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ currency: 'HUF', items: [], prices: [{ value: 12500, currency: 'HUF' }], language: 'en' });
  });

  it('reads no card from a sealed post or the word "áron"', async () => {
    for (const text of ['Eladó 30th boosterek, 30k/db áron', 'Charizard lap jó áron, 15 000 Ft']) {
      const res = await app.inject({ method: 'POST', url: '/v1/price-check', payload: { text, currency: 'HUF' } });
      expect(res.statusCode).toBe(200);
      expect(res.json().items.map((i: { card: { name: string } }) => i.card.name)).not.toContain('Aron');
    }
  });
});
