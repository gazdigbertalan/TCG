import { median, parseGradeKey, type TitlePrinting } from '@tcg/core';
import { sql, type Db } from '@tcg/db';

/** A market price a listing is compared with. */
export interface MarketReference {
  value: number;
  currency: string;
  /** 'cardmarket' | 'tcgplayer' | 'pricecharting' | 'listings' */
  source: string;
  /** 'trend' | 'market' | 'sold_median' | 'ask_median' */
  priceType: string;
  gradeKey: string;
  variant: string | null;
  sampleSize: number | null;
  asOfDate: string | null;
  /** median of asks: the listings it was taken from, so the app can show them */
  sampleIds?: string[];
}

/** Latest stored reference prices of each card (one row per variant/grade/source/type), optionally as of a past date. */
export async function loadReferences(db: Db, cardIds: string[], asOf?: string): Promise<Map<string, MarketReference[]>> {
  const out = new Map<string, MarketReference[]>();
  if (!cardIds.length) return out;
  const r = await db.execute<Record<string, unknown>>(sql`
    select distinct on (card_id, variant, grade_key, source, price_type)
           card_id, variant, grade_key, source, price_type, value, currency, sample_size, as_of_date
    from reference_price
    where card_id in (${sql.join(cardIds.map((id) => sql`${id}`), sql`, `)})
      ${asOf ? sql`and as_of_date <= ${asOf}::date` : sql``}
    order by card_id, variant, grade_key, source, price_type, as_of_date desc`);
  for (const row of r.rows) {
    const id = row.card_id as string;
    const list = out.get(id) ?? [];
    list.push({
      value: Number(row.value),
      currency: (row.currency as string).trim(),
      source: row.source as string,
      priceType: row.price_type as string,
      gradeKey: row.grade_key as string,
      variant: (row.variant as string) ?? null,
      sampleSize: (row.sample_size as number) ?? null,
      asOfDate: row.as_of_date ? String(row.as_of_date).slice(0, 10) : null,
    });
    out.set(id, list);
  }
  return out;
}

// Preference among stored references. Lower = better.
const RAW_PREFS: [source: string, type: string][] = [
  ['cardmarket', 'trend'], ['cardmarket', 'avg30'], ['tcgplayer', 'market'],
];
const VARIANT_PREFS = ['normal', 'holo', 'holofoil', '1st-edition', 'reverse'];
const variantRank = (v: string | null) => {
  const i = VARIANT_PREFS.indexOf(v ?? '');
  return i < 0 ? VARIANT_PREFS.length : i;
};

/**
 * Best stored reference for a grade.
 * raw → Cardmarket trend (EU), else TCGplayer market; main printing first (normal/holo before reverse).
 * graded → sold-price reference for that exact grade (e.g. PriceCharting PSA 10), else the any-grader
 * grade ('G:9') which sold-price sources publish for most grades.
 * `printing` is what a listing title names: a reverse holo is rated against the reverse-holo price only,
 * a special printing (Master Ball, stamped …) has no raw reference here.
 */
export function pickReference(refs: MarketReference[], gradeKey: string, printing: TitlePrinting = null): MarketReference | null {
  if (gradeKey === 'raw') {
    if (printing === 'special') return null;
    for (const [source, type] of RAW_PREFS) {
      const c = refs.filter((r) => r.gradeKey === 'raw' && r.source === source && r.priceType === type && (printing !== 'reverse' || r.variant === 'reverse'))
        .sort((a, b) => variantRank(a.variant) - variantRank(b.variant));
      if (c[0]) return c[0];
    }
    return null;
  }
  const g = parseGradeKey(gradeKey);
  const keys = g ? [gradeKey, `G:${g.grade}`] : [gradeKey];
  for (const k of keys) {
    const c = refs.filter((r) => r.gradeKey === k).sort((a, b) => variantRank(a.variant) - variantRank(b.variant));
    if (c[0]) return c[0];
  }
  return null;
}

/** Fewest live asks with known shipping to use their median as a fallback reference. */
export const ASK_MEDIAN_MIN = 4;

/**
 * Fallback reference from current asking prices (item + shipping, EUR) per card and grade.
 * Asks run above sold prices, so this flags only clear outliers; it is labelled as such in the app.
 */
export function askMedians(items: { cardId: string; gradeKey: string; eur: number | null; id?: string }[]): Map<string, MarketReference> {
  const groups = new Map<string, { eur: number; id?: string }[]>();
  for (const i of items) {
    if (i.eur == null || i.gradeKey === 'unknown') continue;
    const k = `${i.cardId}|${i.gradeKey}`;
    groups.set(k, [...(groups.get(k) ?? []), { eur: i.eur, id: i.id }]);
  }
  const out = new Map<string, MarketReference>();
  for (const [k, vals] of groups) {
    if (vals.length < ASK_MEDIAN_MIN) continue;
    const ids = vals.flatMap((v) => (v.id ? [v.id] : []));
    out.set(k, {
      value: Math.round(median(vals.map((v) => v.eur))! * 100) / 100, currency: 'EUR', source: 'listings', priceType: 'ask_median',
      gradeKey: k.split('|')[1]!, variant: null, sampleSize: vals.length, asOfDate: null,
      ...(ids.length === vals.length ? { sampleIds: ids } : {}),
    });
  }
  return out;
}
