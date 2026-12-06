import { convert, roundMoney, type FxRates } from '@tcg/core';
import { sql, type Db } from '@tcg/db';
import { loadReferences, pickReference, type MarketReference } from './reference.js';

export type CardCondition = 'nm' | 'lp' | 'played';

/**
 * Market references describe Near Mint copies. Worn copies sell for less: a rough, conservative factor,
 * shown in the app as an estimate.
 */
export const CONDITION_FACTOR: Record<CardCondition, number> = { nm: 1, lp: 0.8, played: 0.5 };

/** Selling on eBay costs about this much of the sale price (final value fee + payment), % */
export const SELL_FEE_PCT = 13;

/** Free plan: this many cards (copies) in the collection. */
export const FREE_COLLECTION_LIMIT = Number(process.env.FREE_COLLECTION_LIMIT ?? 50);

export interface CollectionItemView {
  id: string;
  cardId: string;
  card: { name: string; number: string; setName: string; setOfficialCount: number | null; imageUrl: string | null };
  gradeKey: string;
  condition: CardCondition | null;
  quantity: number;
  purchasePrice: number | null;
  purchaseCurrency: string | null;
  /** estimated value of one copy (display currency), null when we have no price for it */
  unitValue: number | null;
  /** unitValue × quantity */
  value: number | null;
  /** the same copies a week ago, when both prices are known */
  valueWeekAgo: number | null;
  /** 'cardmarket' | 'tcgplayer' | 'pricecharting' | 'listings' (median of asks) */
  valueSource: string | null;
  /** roughly what selling one copy on eBay leaves after fees */
  sellKeep: number | null;
  createdAt: string;
}

export interface CollectionSummary {
  currency: string;
  /** copies */
  count: number;
  totalValue: number;
  /** change over 7 days of the copies with a price on both days */
  weekChange: number | null;
  weekChangePct: number | null;
  /** rows without any price */
  unpriced: number;
  /** sum of the purchase prices that were entered */
  invested: number | null;
  limit: number | null;
}

/** Value of one copy in EUR from a reference or, failing that, the median of current asks. */
export function unitValueEur(
  gradeKey: string, condition: CardCondition | null, refs: MarketReference[], askMedianEur: number | null, rates: FxRates,
): { eur: number; source: string } | null {
  const ref = pickReference(refs, gradeKey);
  const factor = gradeKey === 'raw' ? CONDITION_FACTOR[condition ?? 'nm'] : 1;
  if (ref) {
    const eur = convert(ref.value, ref.currency, 'EUR', rates);
    if (eur != null) return { eur: eur * factor, source: ref.source };
  }
  return askMedianEur != null ? { eur: askMedianEur * factor, source: 'listings' } : null;
}

export const sellKeep = (value: number) => value * (1 - SELL_FEE_PCT / 100);

/** Latest daily median ask per card and grade, on or before a date, within two weeks of it (EUR). */
async function askMedians(db: Db, cardIds: string[], asOf: 'today' | 'week'): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!cardIds.length) return out;
  const day = asOf === 'today' ? sql`current_date` : sql`current_date - 7`;
  const r = await db.execute<{ card_id: string; grade_key: string; v: string }>(sql`
    select distinct on (card_id, grade_key) card_id, grade_key, median_ask_eur as v from price_daily
    where card_id in (${sql.join(cardIds.map((id) => sql`${id}`), sql`, `)})
      and median_ask_eur is not null and date <= ${day} and date > ${day} - 14
    order by card_id, grade_key, date desc`);
  for (const x of r.rows) out.set(`${x.card_id}|${x.grade_key}`, Number(x.v));
  return out;
}

export async function getCollection(db: Db, userId: string, currency: string, rates: FxRates, plan = 'free') {
  const r = await db.execute<Record<string, unknown>>(sql`
    select ci.*, c.name, c.number, c.image_url, s.name as set_name, s.official_count
    from collection_item ci join card c on c.id = ci.card_id join card_set s on s.id = c.set_id
    where ci.user_id = ${userId} order by ci.created_at desc`);
  const ids = [...new Set(r.rows.map((x) => x.card_id as string))];
  const weekAgo = String((await db.execute<{ d: string }>(sql`select (current_date - 7)::text as d`)).rows[0]!.d);
  const [refsNow, refsWeek, asksNow, asksWeek] = await Promise.all([
    loadReferences(db, ids), loadReferences(db, ids, weekAgo), askMedians(db, ids, 'today'), askMedians(db, ids, 'week'),
  ]);
  const toDisplay = (eur: number) => {
    const x = convert(eur, 'EUR', currency, rates);
    return x == null ? null : roundMoney(x, currency);
  };

  const items: CollectionItemView[] = r.rows.map((x) => {
    const cardId = x.card_id as string;
    const gradeKey = x.grade_key as string;
    const condition = (x.condition as CardCondition) ?? null;
    const quantity = Number(x.quantity);
    const now = unitValueEur(gradeKey, condition, refsNow.get(cardId) ?? [], asksNow.get(`${cardId}|${gradeKey}`) ?? null, rates);
    const before = unitValueEur(gradeKey, condition, refsWeek.get(cardId) ?? [], asksWeek.get(`${cardId}|${gradeKey}`) ?? null, rates);
    const unit = now ? toDisplay(now.eur) : null;
    // a week-ago value only compares when it comes from the same kind of source
    const unitBefore = now && before && before.source === now.source ? toDisplay(before.eur) : null;
    return {
      id: x.id as string,
      cardId,
      card: {
        name: x.name as string, number: x.number as string, setName: x.set_name as string,
        setOfficialCount: (x.official_count as number) ?? null, imageUrl: (x.image_url as string) ?? null,
      },
      gradeKey, condition, quantity,
      purchasePrice: x.purchase_price != null ? Number(x.purchase_price) : null,
      purchaseCurrency: x.purchase_currency ? String(x.purchase_currency).trim() : null,
      unitValue: unit,
      value: unit != null ? roundMoney(unit * quantity, currency) : null,
      valueWeekAgo: unitBefore != null ? roundMoney(unitBefore * quantity, currency) : null,
      valueSource: now?.source ?? null,
      sellKeep: unit != null ? roundMoney(sellKeep(unit), currency) : null,
      createdAt: new Date(x.created_at as string).toISOString(),
    };
  });

  const compared = items.filter((i) => i.value != null && i.valueWeekAgo != null);
  const nowSum = compared.reduce((s, i) => s + i.value!, 0);
  const beforeSum = compared.reduce((s, i) => s + i.valueWeekAgo!, 0);
  const paid = items.filter((i) => i.purchasePrice != null && i.purchaseCurrency);
  const investedParts = paid.map((i) => convert(i.purchasePrice! * i.quantity, i.purchaseCurrency!, currency, rates));
  const summary: CollectionSummary = {
    currency,
    count: items.reduce((s, i) => s + i.quantity, 0),
    totalValue: roundMoney(items.reduce((s, i) => s + (i.value ?? 0), 0), currency),
    weekChange: compared.length ? roundMoney(nowSum - beforeSum, currency) : null,
    weekChangePct: compared.length && beforeSum > 0 ? Math.round(((nowSum - beforeSum) / beforeSum) * 1000) / 10 : null,
    unpriced: items.filter((i) => i.value == null).length,
    invested: paid.length && investedParts.every((v) => v != null) ? roundMoney(investedParts.reduce((s, v) => s + v!, 0), currency) : null,
    limit: plan === 'free' ? FREE_COLLECTION_LIMIT : null,
  };
  return { summary, items };
}

export interface CollectionInput {
  cardId: string;
  gradeKey: string;
  condition: CardCondition | null;
  quantity: number;
  purchasePrice?: number | null;
  purchaseCurrency?: string | null;
}

/** Copies the user has, for the free-plan limit. */
export async function collectionCount(db: Db, userId: string, excludeId?: string): Promise<number> {
  const r = await db.execute<{ n: number }>(sql`
    select coalesce(sum(quantity), 0)::int as n from collection_item
    where user_id = ${userId} ${excludeId ? sql`and id <> ${excludeId}` : sql``}`);
  return r.rows[0]!.n;
}

/** Add copies; the same card + grade + condition adds to the existing row. Returns the row id. */
export async function addToCollection(db: Db, userId: string, i: CollectionInput): Promise<string> {
  const condition = i.gradeKey === 'raw' ? i.condition ?? 'nm' : null;
  const existing = await db.execute<{ id: string }>(sql`
    select id from collection_item where user_id = ${userId} and card_id = ${i.cardId} and grade_key = ${i.gradeKey}
      and condition is not distinct from ${condition}::card_condition`);
  const price = i.purchasePrice != null ? i.purchasePrice.toFixed(2) : null;
  if (existing.rows[0]) {
    const id = existing.rows[0].id;
    await db.execute(sql`
      update collection_item set quantity = quantity + ${i.quantity}, updated_at = now(),
        purchase_price = coalesce(${price}::numeric, purchase_price), purchase_currency = coalesce(${price != null ? i.purchaseCurrency ?? null : null}, purchase_currency)
      where id = ${id}`);
    return id;
  }
  const r = await db.execute<{ id: string }>(sql`
    insert into collection_item (user_id, card_id, grade_key, condition, quantity, purchase_price, purchase_currency)
    values (${userId}, ${i.cardId}, ${i.gradeKey}, ${condition}::card_condition, ${i.quantity}, ${price}::numeric, ${price != null ? i.purchaseCurrency ?? null : null})
    returning id`);
  return r.rows[0]!.id;
}
