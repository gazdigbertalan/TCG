/**
 * Card identification from text (typed, pasted, shared or read from a screenshot) → which card(s) and grade.
 * No price is read out or compared, and no eBay data is used here. Nothing from the text is stored.
 */
import {
  extractNumbers, normalizeName, parseGrading, parsePrices, parseScanText, titleForRules, titleLanguage, type FxRates, type TextPrice,
} from '@tcg/core';
import { sql, type Db } from '@tcg/db';
import type { ListingsConfig } from './config.js';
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
  /** 'raw' | 'PSA:10' ... as read from the text */
  gradeKey: string;
  /** kept null for app builds that still read them */
  asked: null; market: null; verdict: null; lowestAsk: null;
  /** sure: number + name agree · guess: name only, several printings possible */
  match: 'sure' | 'guess';
}

// a post with more cards than this shows the first ones
const MAX_ITEMS = 15;

export interface PriceCheckResult {
  items: PriceCheckItem[];
  /** other printings when the post named a card without its number */
  alternatives: PriceCheckCard[];
  /** always empty: prices are not read out */
  prices: TextPrice[];
  /** language the post names ('en' unless it says Japanese, German ...) */
  language: string;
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

const item = (card: PriceCheckCard, gradeKey: string, match: PriceCheckItem['match']): PriceCheckItem =>
  ({ card, gradeKey, match, asked: null, market: null, verdict: null, lowestAsk: null });

const gradeOf = (text: string) => {
  const g = parseGrading(text);
  return g.grader && g.grade != null ? g.gradeKey : 'raw';
};

/**
 * Read a text. Each "name number" mention becomes an item; in a list, each line with a name (and a price,
 * which only marks it as an item line) does too. A text that names a card without its number gives one guessed
 * item plus alternatives.
 */
export async function checkPrice(
  db: Db, _cfg: ListingsConfig, input: PriceCheckInput, _opts?: { currency: string; rates: FxRates; country: string },
): Promise<PriceCheckResult> {
  const text = input.text.slice(0, 5000);
  const language = titleLanguage(titleForRules(text));
  const done = (items: PriceCheckItem[], alternatives: PriceCheckCard[]): PriceCheckResult => ({ items, alternatives, prices: [], language });

  if (input.cardId) {
    const r = await db.execute<Record<string, unknown>>(sql`select ${CARD_COLS} from card c join card_set s on s.id = c.set_id where c.id = ${input.cardId}`);
    if (!r.rows[0]) return done([], []);
    return done([item(toCard(r.rows[0]), input.gradeKey ?? gradeOf(text), 'sure')], []);
  }

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const pricesIn = (l: string | undefined): TextPrice[] => (l ? parsePrices(l) : []);
  const found: { card: PriceCheckCard; grade: string; match: PriceCheckItem['match']; alternatives?: PriceCheckCard[] }[] = [];
  let numbered = false;
  const numberedLines = new Set<number>();
  for (const [i, line] of lines.entries()) {
    for (const p of extractNumbers(line).pairs) {
      numbered = true;
      numberedLines.add(i);
      const context = normalizeName([lines[i - 1], line, lines[i + 1]].filter(Boolean).join(' '));
      const card = await cardByNumber(db, context, p.number, p.total);
      if (!card || found.some((f) => f.card.id === card.id)) continue;
      found.push({ card, grade: gradeOf(`${line} ${lines[i + 1] ?? ''}`), match: 'sure' });
    }
  }
  // a list of several cards, some without a number ("Charizard ex PSA 10 – 180e"): each such line names its own
  // card; the name gives no printing, so these are guesses
  const nameLines = lines.map((l, i) => ({ l, i })).filter(({ l, i }) => !numberedLines.has(i) && pricesIn(l).length > 0);
  if (found.length + nameLines.length >= 2) {
    for (const { l } of nameLines) {
      if (found.length >= MAX_ITEMS) break;
      const r = await cardsByName(db, normalizeName(l));
      const card = r.cards[0];
      if (!card || found.some((f) => f.card.name === card.name && f.match === 'guess')) continue;
      found.push({ card, grade: gradeOf(l), match: 'guess', alternatives: r.cards.slice(1) });
    }
  }
  if (found.length) {
    return done(found.slice(0, MAX_ITEMS).map((f) => item(f.card, f.grade, f.match)), found.length === 1 ? found[0]!.alternatives ?? [] : []);
  }

  // A screenshot of a card photo: name and number on different lines, as the camera scanner reads them.
  const scan = await matchScan(db, parseScanText(lines), 4).catch(() => null);
  const scanned = (scan?.candidates ?? []).map(fromScan);
  if (scan?.confident && scanned[0]) return done([item(scanned[0], gradeOf(text), 'sure')], []);

  // no collector number: the best-named card, newest printing first, the others to choose from.
  // A number we could not place (another set, a Japanese card) means no guess: only the printings to pick from.
  let named: { cards: PriceCheckCard[]; ws: number } | null = null;
  for (const line of lines.slice(0, 60)) {
    const r = await cardsByName(db, normalizeName(line));
    if (r.cards.length && (!named || r.ws > named.ws)) named = r;
  }
  if (named) {
    if (numbered) return done([], named.cards);
    return done([item(named.cards[0]!, gradeOf(text), 'guess')], named.cards.slice(1));
  }
  return done([], scanned);
}
