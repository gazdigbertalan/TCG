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

  it('reads several cards without numbers, and one price for all of them', async () => {
    const res = await app.inject({ method: 'POST', url: '/v1/price-check', payload: { currency: 'HUF',
      text: 'Eladó!\nCharizard ex PSA 10 - 180 000 Ft\nPikachu V - 15 000 Ft\nUmbreon VMAX - 900 000 Ft' } });
    expect(res.statusCode).toBe(200);
    const names = res.json().items.map((i: { card: { name: string } }) => i.card.name);
    expect(names).toEqual(expect.arrayContaining(['Charizard ex', 'Pikachu V', 'Umbreon VMAX']));
    expect(res.json().items.every((i: { match: string }) => i.match === 'guess')).toBe(true);

    const lot = await app.inject({ method: 'POST', url: '/v1/price-check', payload: { currency: 'HUF',
      text: 'Charizard ex 199/165\nPikachu V TG16/TG30\nA kettő együtt 300 000 Ft' } });
    expect(lot.json().items).toHaveLength(2);
    expect(lot.json().items.every((i: { asked: unknown }) => i.asked === null)).toBe(true);
    expect(lot.json().bundle).toMatchObject({ asked: { value: 300000, currency: 'HUF' }, count: 2 });
  });
});
