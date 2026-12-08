/**
 * "Is this a good price?": a sale post (shared text or the text read from a screenshot) → which card(s),
 * which grade, what price, and how that price compares with the market. Nothing from the post is stored.
 */
import {
  convert, extractNumbers, parseGradeKey, normalizeName, parseGrading, parsePrices, parseScanText, rateDeal, roundMoney, titleForRules, titleLanguage,
  type DealLabel, type FxRates, type TextPrice,
} from '@tcg/core';
import { sql, type Db } from '@tcg/db';
import type { ListingsConfig } from './config.js';
import { getCardListings, refreshCardListings } from './listings.js';
import { askMedians, loadReferences, pickReference } from './reference.js';
import { matchScan, type ScanCandidate } from './scan.js';

export interface PriceCheckCard {
  id: string;
  name: string;
  number: string;
  setName: string;
  setOfficialCount: number | null;
  releaseDate: string | null;
  imageUrl: string | null;
}

export interface PriceCheckItem {
  card: PriceCheckCard;
  /** 'raw' | 'PSA:10' ... as read from the post */
  gradeKey: string;
  /** the price the post asks, as written and in the display currency */
  asked: { value: number; currency: string; display: number | null } | null;
  market: { value: number; currency: string; source: string; priceType: string; sampleSize: number | null } | null;
  verdict: { label: DealLabel; diffPct: number } | null;
  /** cheapest buy-now offer of the same grade we know of, incl. shipping (display currency) */
  /** the cheapest buy-now copy of this card and grade, delivered: value = price + postage + VAT + customs (estimate) */
  lowestAsk: {
    value: number; currency: string; url: string; marketplace: string;
    price: number; shipping: number | null; vat: number; duty: number; vatRate: number;
    /** -12: the asked price is 12 % under this delivered price */
    askedDiffPct: number | null;
  } | null;
  /** sure: number + name agree · guess: name only, several printings possible */
  match: 'sure' | 'guess';
}

// a post with more cards than this shows the first ones
const MAX_ITEMS = 15;
// one price for every card of the post: "all for 50e", "a három együtt 45e", "zusammen 80€"
const BUNDLE = /\b(egy[uü]tt|[oö]sszesen|egyben|csomagban|for all|all for|together|the lot|lot price|bundle price|zusammen|insgesamt|im paket|le tout|en lot|tutto a|todo por)\b/i;

export interface PriceCheckResult {
  items: PriceCheckItem[];
  /** other printings when the post named a card without its number */
  alternatives: PriceCheckCard[];
  prices: TextPrice[];
  /** language the post names ('en' unless it says Japanese, German ...) */
  language: string;
  /** one price for all the post's cards: the asked price against the sum of their market prices (display currency) */
  bundle?: {
    asked: { value: number; currency: string; display: number | null };
    marketSum: number | null; currency: string; pricedCount: number; count: number;
    verdict: { label: DealLabel; diffPct: number } | null;
  } | null;
}

export interface PriceCheckInput {
  text: string;
  /** chosen by the user: skip recognition */
  cardId?: string;
  gradeKey?: string;
  price?: { value: number; currency: string };
}

const toCard = (r: Record<string, unknown>): PriceCheckCard => ({
  id: r.id as string,
  name: r.name as string,
  number: r.number as string,
  setName: r.set_name as string,
  setOfficialCount: (r.official_count as number) ?? null,
  releaseDate: r.release_date ? String(r.release_date).slice(0, 10) : null,
  imageUrl: (r.image_url as string) ?? null,
});
const fromScan = (c: ScanCandidate): PriceCheckCard => ({
  id: c.id, name: c.name, number: c.number, setName: c.set.name, setOfficialCount: c.set.officialCount,
  releaseDate: c.set.releaseDate, imageUrl: c.imageUrl,
});
const CARD_COLS = sql`c.id, c.name, c.number, c.image_url, s.name as set_name, s.official_count, s.release_date`;

/** The card a "name 199/165" mention means: the number decides, the name must appear around it. */
async function cardByNumber(db: Db, context: string, number: string, total: number | null) {
  const r = await db.execute<Record<string, unknown>>(sql`
    select ${CARD_COLS}, word_similarity(c.name_normalized, ${context}) as ws,
           ${total != null ? sql`(s.official_count = ${total})` : sql`false`} as total_match
    from card c join card_set s on s.id = c.set_id
    where c.number_normalized = ${number} and c.language = 'en'
    order by word_similarity(c.name_normalized, ${context}) + case when ${total != null ? sql`s.official_count = ${total}` : sql`false`} then 0.5 else 0 end desc,
             s.release_date desc nulls last
    limit 3`);
  const best = r.rows[0];
  if (!best || Number(best.ws) < 0.6) return null;
  // another set's card with the same number: the set size must agree when the post gives one
  if (total != null && !best.total_match) return null;
  return toCard(best);
}

/** Cards a line names without a number: every printing of the best-matching name, newest first. */
// everyday words that spell a short Pokémon name: "30k/db áron" (HU: "at a price of") is not Aron,
// "abra" (ES/PT: open) not Abra, "paras" (FI: best) not Paras
const NAME_LOOKALIKES = /(^|[^\p{L}])(áron|aron|abra|paras)(?=[^\p{L}]|$)/giu;
// a post about sealed product ("30th boosterek", "ETB", "display") names no single card unless it gives a number
const SEALED_WORDS = /\b(boosters?\w*|packs?|box(es)?|display|etb|elite trainer|tins?|bundles?|doboz\w*|csomag\w*|kiszerel\w*)\b/i;

async function cardsByName(db: Db, rawLine: string): Promise<{ cards: PriceCheckCard[]; ws: number }> {
  if (SEALED_WORDS.test(rawLine)) return { cards: [], ws: 0 };
  const line = rawLine.replace(NAME_LOOKALIKES, '$1 ');
  if (!line.trim()) return { cards: [], ws: 0 };
  const r = await db.execute<{ name_normalized: string; ws: number }>(sql`
    select c.name_normalized, max(word_similarity(c.name_normalized, ${line})) as ws
    from card c
    where c.language = 'en' and c.name_normalized <% ${line} and length(c.name_normalized) >= 4
    group by c.name_normalized
    order by ws desc, length(c.name_normalized) desc
    limit 1`);
  const best = r.rows[0];
  if (!best || Number(best.ws) < 0.8) return { cards: [], ws: 0 };
  const cards = await db.execute<Record<string, unknown>>(sql`
    select ${CARD_COLS} from card c join card_set s on s.id = c.set_id
    where c.name_normalized = ${best.name_normalized} and c.language = 'en'
    order by s.release_date desc nulls last limit 12`);
  return { cards: cards.rows.map(toCard), ws: Number(best.ws) };
}

async function evaluate(
  db: Db, cfg: ListingsConfig, card: PriceCheckCard, gradeKey: string, price: { value: number; currency: string } | null,
  to: string, rates: FxRates, country: string, match: PriceCheckItem['match'], refresh: boolean,
): Promise<PriceCheckItem> {
  if (refresh) await refreshCardListings(db, cfg, card.id).catch(() => null);
  const refs = (await loadReferences(db, [card.id])).get(card.id) ?? [];
  // only this grade's listings: the 100 cheapest of all grades are raw copies for most cards, and would leave a slab with none
  const pg = parseGradeKey(gradeKey);
  const views = (await getCardListings(db, card.id, {
    displayCurrency: to, rates, deliveryCountry: country, landed: cfg.landed, limit: 200,
    ...(pg ? { grading: 'graded' as const, graders: [pg.grader], minGrade: pg.grade, maxGrade: pg.grade } : { grading: 'raw' as const }),
  }))
    .filter((v) => v.gradeKey === gradeKey);
  const buyNow = views.filter((v) => v.listingType !== 'auction' && v.converted?.total != null);
  const ref = pickReference(refs, gradeKey)
    ?? askMedians(buyNow.map((v) => ({ cardId: card.id, gradeKey, eur: convert(v.price, v.currency, 'EUR', rates) }))).get(`${card.id}|${gradeKey}`)
    ?? null;
  // cheapest at the buyer's door (VAT and customs included), not by sticker price
  const door = (v: (typeof buyNow)[number]) => v.landed?.currency === to ? v.landed.total : v.converted!.total!;
  const cheapest = buyNow.slice().sort((a, b) => door(a) - door(b))[0];
  const priceEur = price ? convert(price.value, price.currency, 'EUR', rates) : null;
  const refEur = ref ? convert(ref.value, ref.currency, 'EUR', rates) : null;
  const display = (v: number, cur: string) => { const x = convert(v, cur, to, rates); return x == null ? null : roundMoney(x, to); };
  const r = priceEur != null && refEur != null ? rateDeal(priceEur, refEur) : null;
  return {
    card, gradeKey, match,
    asked: price ? { ...price, display: display(price.value, price.currency) } : null,
    market: ref ? { value: display(ref.value, ref.currency) ?? ref.value, currency: display(ref.value, ref.currency) != null ? to : ref.currency, source: ref.source, priceType: ref.priceType, sampleSize: ref.sampleSize } : null,
    verdict: r,
    lowestAsk: cheapest ? (() => {
      const landed = cheapest.landed?.currency === to ? cheapest.landed : null;
      const value = roundMoney(door(cheapest), to);
      const askedTo = price ? display(price.value, price.currency) : null;
      return {
        value, currency: to, url: cheapest.url, marketplace: cheapest.marketplace,
        price: cheapest.converted!.price, shipping: cheapest.converted!.shipping,
        vat: landed ? roundMoney(landed.vat, to) : 0, duty: landed ? roundMoney(landed.duty + landed.fees, to) : 0, vatRate: landed?.vatRate ?? 0,
        askedDiffPct: askedTo != null && value > 0 ? Math.round((askedTo / value - 1) * 100) : null,
      };
    })() : null,
  };
}

const gradeOf = (text: string) => {
  const g = parseGrading(text);
  return g.grader && g.grade != null ? g.gradeKey : 'raw';
};

/**
 * Read a post. Each "name number" mention becomes an item, priced by the price on its own line, else the next line,
 * else the post's only price. A post that names a card without its number gives one guessed item plus alternatives.
 */
export async function checkPrice(
  db: Db, cfg: ListingsConfig, input: PriceCheckInput, opts: { currency: string; rates: FxRates; country: string },
): Promise<PriceCheckResult> {
  const text = input.text.slice(0, 5000);
  const prices = parsePrices(text);
  const language = titleLanguage(titleForRules(text));
  const single = prices.length && prices.every((p) => p.value === prices[0]!.value && p.currency === prices[0]!.currency) ? prices[0]! : null;
  const ev = (card: PriceCheckCard, grade: string, price: { value: number; currency: string } | null, match: PriceCheckItem['match'], refresh: boolean) =>
    evaluate(db, cfg, card, grade, price, opts.currency, opts.rates, opts.country, match, refresh);

  if (input.cardId) {
    const r = await db.execute<Record<string, unknown>>(sql`select ${CARD_COLS} from card c join card_set s on s.id = c.set_id where c.id = ${input.cardId}`);
    if (!r.rows[0]) return { items: [], alternatives: [], prices, language };
    const price = input.price ?? (single ? { value: single.value, currency: single.currency } : null);
    return { items: [await ev(toCard(r.rows[0]), input.gradeKey ?? gradeOf(text), price, 'sure', true)], alternatives: [], prices, language };
  }

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const pricesIn = (l: string | undefined) => (l ? parsePrices(l) : []);
  const found: { card: PriceCheckCard; grade: string; price: TextPrice | null; match: PriceCheckItem['match']; alternatives?: PriceCheckCard[] }[] = [];
  const bundle = BUNDLE.test(text) && prices.length > 0 && new Set(prices.map((p) => `${p.value}|${p.currency}`)).size === 1;
  let numbered = false;
  const numberedLines = new Set<number>();
  for (const [i, line] of lines.entries()) {
    for (const p of extractNumbers(line).pairs) {
      numbered = true;
      numberedLines.add(i);
      const context = normalizeName([lines[i - 1], line, lines[i + 1]].filter(Boolean).join(' '));
      const card = await cardByNumber(db, context, p.number, p.total);
      if (!card || found.some((f) => f.card.id === card.id)) continue;
      const price = bundle ? null : pricesIn(line)[0] ?? pricesIn(lines[i + 1])[0] ?? single ?? null;
      found.push({ card, grade: gradeOf(`${line} ${lines[i + 1] ?? ''}`), price, match: 'sure' });
    }
  }
  // a post listing several cards, some without a number ("Charizard ex PSA 10 – 180e"): each priced line names
  // its own card; the name gives no printing, so these are guesses
  const pricedNameLines = lines.map((l, i) => ({ l, i })).filter(({ l, i }) => !numberedLines.has(i) && pricesIn(l).length > 0);
  if (found.length + pricedNameLines.length >= 2) {
    for (const { l } of pricedNameLines) {
      if (found.length >= MAX_ITEMS) break;
      const r = await cardsByName(db, normalizeName(l));
      const card = r.cards[0];
      if (!card || found.some((f) => f.card.name === card.name && f.match === 'guess')) continue;
      found.push({ card, grade: gradeOf(l), price: bundle ? null : pricesIn(l)[0] ?? null, match: 'guess', alternatives: r.cards.slice(1) });
    }
  }
  if (found.length) {
    const items = await Promise.all(found.slice(0, MAX_ITEMS).map((f, k) =>
      ev(f.card, f.grade, f.price ? { value: f.price.value, currency: f.price.currency } : null, f.match, k < 3)));
    // "all three for 50e": one price for the lot, against the sum of the cards' market prices
    let lot: PriceCheckResult['bundle'] = null;
    if (bundle && items.length >= 2) {
      const p = prices[0]!;
      const askedTo = convert(p.value, p.currency, opts.currency, opts.rates);
      const priced = items.filter((it) => it.market && it.market.currency === opts.currency);
      const sum = priced.reduce((a, it) => a + it.market!.value, 0);
      lot = {
        asked: { value: p.value, currency: p.currency, display: askedTo != null ? roundMoney(askedTo, opts.currency) : null },
        marketSum: priced.length ? roundMoney(sum, opts.currency) : null, currency: opts.currency,
        pricedCount: priced.length, count: items.length,
        verdict: askedTo != null && priced.length === items.length ? rateDeal(askedTo, sum) : null,
      };
    }
    return { items, alternatives: found.length === 1 ? found[0]!.alternatives ?? [] : [], prices, language, bundle: lot };
  }

  // A screenshot of a card photo: name and number on different lines, as the camera scanner reads them.
  const scan = await matchScan(db, parseScanText(lines), 4).catch(() => null);
  const scanned = (scan?.candidates ?? []).map(fromScan);
  if (scan?.confident && scanned[0]) {
    const price = single ?? prices[0] ?? null;
    const item = await ev(scanned[0], gradeOf(text), price ? { value: price.value, currency: price.currency } : null, 'sure', true);
    return { items: [item], alternatives: [], prices, language };
  }

  // no collector number: the best-named card (a screenshot starts with the app's own lines, so look at all of
  // them and keep the best), newest printing first, the others to choose from.
  // A number we could not place (another set, a Japanese card) means no guess: only the printings to pick from.
  let named: { cards: PriceCheckCard[]; ws: number; line: string } | null = null;
  for (const line of lines.slice(0, 60)) {
    const r = await cardsByName(db, normalizeName(line));
    if (r.cards.length && (!named || r.ws > named.ws)) named = { ...r, line };
  }
  if (named) {
    if (numbered) return { items: [], alternatives: named.cards, prices, language };
    const price = pricesIn(named.line)[0] ?? single ?? null;
    const item = await ev(named.cards[0]!, gradeOf(text), price ? { value: price.value, currency: price.currency } : null, 'guess', true);
    return { items: [item], alternatives: named.cards.slice(1), prices, language };
  }
  if (scanned.length) return { items: [], alternatives: scanned, prices, language };
  return { items: [], alternatives: [], prices, language };
}
