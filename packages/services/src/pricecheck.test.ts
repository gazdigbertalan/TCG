import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import type { ListingSource } from '@tcg/connectors';
import { card, cardSet, createDb, game, referencePrice, sql } from '@tcg/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkPrice } from './pricecheck.js';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });
const { db, pool } = createDb();
const rates = { EUR: 1, USD: 1.1, HUF: 400 };
const source: ListingSource = { id: 'pc-test', async search() { return []; } };
const cfg = { source, marketplaces: ['ebay_de' as const], deliveryCountry: 'HU', maxAgeMinutes: 0, maxPages: 1, scanMaxPages: 1, dailyCallLimit: 0, landed: { dutyPct: 0, clearanceFeeEur: 10, iossLimitEur: 150 } };
const opts = { currency: 'HUF', rates, country: 'HU' };
const ids: Record<string, string> = {};

const cleanup = async () => {
  await db.execute(sql`delete from listing_fetch where source = 'pc-test'`);
  await db.execute(sql`delete from card_set where catalog_key like 'pc-test:%'`);
};

beforeAll(async () => {
  await cleanup();
  await db.insert(game).values({ id: 'pokemon', name: 'Pokémon TCG' }).onConflictDoNothing();
  const [a, b] = await db.insert(cardSet).values([
    { gameId: 'pokemon', catalogKey: 'pc-test:a', code: 'pca', name: 'Pricecheck Flames', officialCount: 165, releaseDate: '2099-03-01' },
    { gameId: 'pokemon', catalogKey: 'pc-test:b', code: 'pcb', name: 'Pricecheck Base', officialCount: 102, releaseDate: '1999-01-09' },
  ]).returning();
  const cards = await db.insert(card).values([
    { gameId: 'pokemon', setId: a!.id, catalogKey: 'pc-test:a-199', name: 'Quizzard ex', nameNormalized: 'quizzard ex', number: '199', numberNormalized: '199' },
    { gameId: 'pokemon', setId: b!.id, catalogKey: 'pc-test:b-4', name: 'Quizzard', nameNormalized: 'quizzard', number: '4', numberNormalized: '4' },
    { gameId: 'pokemon', setId: a!.id, catalogKey: 'pc-test:a-25', name: 'Voltorbix', nameNormalized: 'voltorbix', number: '025', numberNormalized: '25' },
  ]).returning();
  ids.ex = cards[0]!.id; ids.base = cards[1]!.id; ids.volt = cards[2]!.id;
  const today = new Date().toISOString().slice(0, 10);
  await db.insert(referencePrice).values([
    { cardId: ids.ex, variant: 'holo', gradeKey: 'raw', source: 'cardmarket', priceType: 'trend', value: '100', currency: 'EUR', asOfDate: today },
    { cardId: ids.ex, variant: 'holo', gradeKey: 'PSA:10', source: 'pricecharting', priceType: 'market', value: '400', currency: 'EUR', asOfDate: today },
    { cardId: ids.volt, variant: 'normal', gradeKey: 'raw', source: 'cardmarket', priceType: 'trend', value: '10', currency: 'EUR', asOfDate: today },
  ]);
});

afterAll(async () => {
  await cleanup();
  await pool.end();
});

describe('checkPrice', () => {
  it('reads the card, the price and rates it against the market', async () => {
    const r = await checkPrice(db, cfg, { text: 'Eladó!\nQuizzard ex 199/165 NM\n32 000 Ft + posta' }, opts);
    expect(r.items).toHaveLength(1);
    const it = r.items[0]!;
    expect(it.card.id).toBe(ids.ex);
    expect(it.match).toBe('sure');
    expect(it.asked).toEqual({ value: 32000, currency: 'HUF', display: 32000 });
    expect(it.market).toMatchObject({ value: 40000, currency: 'HUF', source: 'cardmarket' });
    expect(it.verdict).toEqual({ label: 'underpriced', diffPct: -20 });
  });

  it('uses the graded market price when the post names a grade', async () => {
    const r = await checkPrice(db, cfg, { text: 'Quizzard ex 199/165 PSA 10 - 150 000 Ft' }, opts);
    expect(r.items[0]).toMatchObject({ gradeKey: 'PSA:10', verdict: { diffPct: -6 } });
  });

  it('keeps several cards apart, each with the price on its line', async () => {
    const r = await checkPrice(db, cfg, { text: 'Quizzard ex 199/165 - 50 000 Ft\nVoltorbix 025/165 - 2000 Ft' }, opts);
    expect(r.items.map((i) => [i.card.id, i.asked?.value, i.verdict?.label])).toEqual([[ids.ex, 50000, 'overpriced'], [ids.volt, 2000, 'underpriced']]);
  });

  it('does not take another set\'s card with the same number', async () => {
    const r = await checkPrice(db, cfg, { text: 'Quizzard 4/130 Base Set 2' }, opts);
    expect(r.items).toHaveLength(0);
    expect(r.alternatives.map((c) => c.id)).toEqual([ids.base]);
  });

  it('without a number: the newest printing as a guess, the others to choose from', async () => {
    const r = await checkPrice(db, cfg, { text: 'Eladó egy szép Quizzard, 20e ft' }, opts);
    expect(r.items[0]).toMatchObject({ match: 'guess', asked: { value: 20000, currency: 'HUF' } });
    expect(r.items[0]!.card.name).toBe('Quizzard');
    expect(r.alternatives).toEqual([]);
  });

  it('checks the card the user picked, with their price', async () => {
    const r = await checkPrice(db, cfg, { text: '', cardId: ids.volt, price: { value: 15, currency: 'EUR' } }, opts);
    expect(r.items[0]).toMatchObject({ card: { id: ids.volt }, verdict: { label: 'overpriced', diffPct: 50 } });
  });

  it('reads a screenshot: app lines first, the card photo\'s name and number on separate lines', async () => {
    const junk = Array.from({ length: 20 }, (_, i) => `Kovacs Peter ${i} perce · Csoport tag`);
    const r = await checkPrice(db, cfg, { text: [...junk, 'Elado, 12 000 Ft', 'Voltorbix', 'HP 70', '025/165'].join('\n') }, opts);
    expect(r.items[0]?.card.id).toBe(ids.volt);
    expect(r.items[0]?.asked).toMatchObject({ value: 12000, currency: 'HUF' });
  });

  it('finds a card named far down a screenshot', async () => {
    const junk = Array.from({ length: 20 }, (_, i) => `Like Comment Share ${i}`);
    const r = await checkPrice(db, cfg, { text: [...junk, 'Quizzard ex elado 20e'].join('\n') }, opts);
    expect(r.items[0]?.card.name).toBe('Quizzard ex');
  });

  it('notices a Japanese post', async () => {
    expect((await checkPrice(db, cfg, { text: 'Quizzard ex 199/165 Japanese 10000 Ft' }, opts)).language).toBe('ja');
  });
});
