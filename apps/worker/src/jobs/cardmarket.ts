import { referencePrice, sql, type Db } from '@tcg/db';
import type { Logger } from 'pino';
import manual from './cardmarket-manual.json' with { type: 'json' };

/**
 * TCGdex sometimes gives two printings one Cardmarket product (Flareon EX RC6 and the full art RC28 both 288515):
 * their prices are left out there. Cardmarket's own public product list tells them apart: a product is named with
 * its attacks ("Flareon EX [Flash Fire | Blaze Ball]") in its expansion, and printings that share name and attacks
 * were listed in card-number order. Each such card gets its own product (external id cardmarketFixed) and its
 * prices from Cardmarket's public price guide.
 */
const BASE = 'https://downloads.s3.cardmarket.com/productCatalog';
type Product = { idProduct: number; name: string; idExpansion: number };
type Guide = Record<string, number | null> & { idProduct: number };

export async function fixSharedCardmarket(db: Db, log: Logger) {
  const get = async <T>(path: string) => {
    const r = await fetch(`${BASE}/${path}`, { headers: { 'user-agent': 'holo-hunter/1.0 (+https://holohunter.eu)' } });
    if (!r.ok) throw new Error(`cardmarket ${path}: ${r.status}`);
    return (await r.json()) as T;
  };
  const products = (await get<{ products: Product[] }>('productList/products_singles_6.json')).products;
  const guideFile = await get<{ createdAt: string; priceGuides: Guide[] }>('priceGuide/price_guide_6.json');
  const guide = new Map(guideFile.priceGuides.map((g) => [g.idProduct, g]));
  const asOf = guideFile.createdAt.slice(0, 10);
  const byId = new Map(products.map((p) => [p.idProduct, p]));
  const byExp = new Map<number, Product[]>();
  for (const p of products) byExp.set(p.idExpansion, [...(byExp.get(p.idExpansion) ?? []), p]);

  const rows = (await db.execute<{ id: string; name: string; number: string; moves: string[] | null; variants: Record<string, boolean> | null; cm: string; tcgdex: string | null }>(sql`
    select id, name, number, moves, variants, external_ids->>'cardmarket' as cm, external_ids->>'tcgdex' as tcgdex from card
    where external_ids->>'cardmarket' in (select external_ids->>'cardmarket' from card where external_ids ? 'cardmarket'
      group by 1 having count(*) > 1)`)).rows;
  const groups = new Map<string, typeof rows>();
  for (const r of rows) groups.set(r.cm, [...(groups.get(r.cm) ?? []), r]);

  const base = (n: string) => n.split(' [')[0]!.trim().toLowerCase();
  const attacks = (n: string) => [...(n.match(/\[(.*)\]/)?.[1] ?? '').split('|').map((a) => a.trim().toLowerCase()).filter(Boolean)].sort().join('|');
  const own = (r: (typeof rows)[number]) => [...(r.moves ?? []).map((m) => m.toLowerCase())].sort().join('|');
  const numKey = (n: string) => { const m = n.match(/^([a-z]*)(\d+)/i); return m ? [m[1]!.toLowerCase(), Number(m[2])] as const : [n, 0] as const; };
  const byNumber = (a: (typeof rows)[number], b: (typeof rows)[number]) => {
    const x = numKey(a.number), y = numKey(b.number);
    return x[0] === y[0] ? x[1] - y[1] : x[0] < y[0] ? -1 : 1;
  };

  let fixed = 0, left = 0;
  for (const [cm, cards] of groups) {
    const p = byId.get(Number(cm));
    const inExp = p ? byExp.get(p.idExpansion) ?? [] : [];
    const out = new Map<string, number>();
    // checked by hand first (docs/cardmarket): those cards and their products are settled
    const hand = new Map(cards.flatMap((c) => {
      const id = c.tcgdex ? (manual.mapping as Record<string, number>)[c.tcgdex] : undefined;
      return id ? [[c.id, id] as const] : [];
    }));
    for (const [id, prod] of hand) out.set(id, prod);
    const taken = new Set(hand.values());
    const open = cards.filter((c) => !hand.has(c.id));
    for (const key of new Set(open.map((c) => `${c.name.toLowerCase()}#${own(c)}`))) {
      const [name, atk] = key.split('#') as [string, string];
      const same = open.filter((c) => `${c.name.toLowerCase()}#${own(c)}` === key).sort(byNumber);
      const prods = inExp.filter((q) => !taken.has(q.idProduct) && base(q.name) === name && (!atk || attacks(q.name) === atk)).sort((a, b) => a.idProduct - b.idProduct);
      // as many products as cards (checked against TCGdex on the cards it maps alone: same attacks paired in number
      // order agree 98.7% this way, 96% when spare products are allowed); otherwise left out
      // and not across numbering styles: Skyridge's holo H19 and regular 20 Magneton were listed the other way round
      const styles = new Set(same.map((c) => numKey(c.number)[0]));
      if (prods.length === same.length && styles.size === 1) same.forEach((c, i) => out.set(c.id, prods[i]!.idProduct));
    }
    // all of the group told apart, each with a product of its own; otherwise none but the hand-checked ones (a wrong
    // price is worse than none)
    if (out.size !== cards.length || new Set(out.values()).size !== cards.length) {
      for (const [k, v] of [...out]) if (!hand.has(k) || [...out.values()].filter((x) => x === v).length > 1) out.delete(k);
      left += cards.length - out.size;
      const ids = cards.filter((c) => !out.has(c.id)).map((c) => sql`${c.id}::uuid`);
      await db.execute(sql`update card set external_ids = external_ids - 'cardmarketFixed' where id = any(array[${sql.join(ids, sql`, `)}])`);
      await db.execute(sql`delete from reference_price where source = 'cardmarket' and card_id = any(array[${sql.join(ids, sql`, `)}])`);
    }
    for (const c of cards.filter((x) => out.has(x.id))) {
      const id = out.get(c.id)!;
      await db.execute(sql`update card set external_ids = external_ids || ${JSON.stringify({ cardmarketFixed: id })}::jsonb where id = ${c.id}::uuid`);
      await db.execute(sql`delete from reference_price where card_id = ${c.id}::uuid and source = 'cardmarket'`);
      fixed++;
    }
  }

  // every card's Cardmarket price straight from Cardmarket's price guide (a day fresher than TCGdex's copy of it):
  // its own product, or the one told apart above; none for a product shared by printings not told apart
  const all = (await db.execute<{ id: string; variants: Record<string, boolean> | null; cm: string }>(sql`
    select id, variants, coalesce(external_ids->>'cardmarketFixed', external_ids->>'cardmarket') as cm from card
    where external_ids ? 'cardmarketFixed' or (external_ids ? 'cardmarket' and external_ids->>'cardmarket' not in (
      select external_ids->>'cardmarket' from card where external_ids ? 'cardmarket' group by 1 having count(*) > 1))`)).rows;
  const values: (typeof referencePrice.$inferInsert)[] = [];
  for (const c of all) {
    const g = guide.get(Number(c.cm));
    if (g) values.push(...pricePoints(g, c.variants).map((pt) => ({
      cardId: c.id, variant: pt.variant, gradeKey: 'raw', source: 'cardmarket', priceType: pt.priceType,
      value: pt.value.toFixed(2), currency: 'EUR', asOfDate: asOf,
    })));
  }
  for (let i = 0; i < values.length; i += 2000) {
    await db.insert(referencePrice).values(values.slice(i, i + 2000)).onConflictDoUpdate({
      target: [referencePrice.cardId, referencePrice.variant, referencePrice.gradeKey, referencePrice.source, referencePrice.priceType, referencePrice.asOfDate],
      set: { value: sql`excluded.value`, currency: sql`excluded.currency` },
    });
  }
  log.info({ groups: groups.size, fixed, left, priced: all.length, prices: values.length, asOf }, 'cardmarket: price guide applied');
  return { groups: groups.size, fixed, left, priced: all.length, asOf };
}

/** a guide row as the card's price points: its main printing (holo-only cards: holo), and reverse holo when it has one */
function pricePoints(g: Guide, variants: Record<string, boolean> | null) {
  const v = variants ?? {};
  const primary = v.normal === false && v.holo ? 'holo' : 'normal';
  const points: { variant: string; priceType: string; value: number }[] = [];
  const push = (variant: string, suffix: string) => {
    for (const [field, priceType] of [['trend', 'trend'], ['avg30', 'avg30'], ['avg7', 'avg7'], ['low', 'low']] as const) {
      const x = g[`${field}${suffix}`];
      // a few cents is Cardmarket's placeholder for a card hardly sold (Mewtwo EX 61: 0,02 €), not a price
      if (typeof x === 'number' && x >= 0.05) points.push({ variant, priceType, value: x });
    }
  };
  push(primary, '');
  // Cardmarket's "-holo" columns are the reverse-holo printing for cards that have one
  if (v.reverse) push('reverse', '-holo');
  return points;
}
