/** Sealed products: catalog rows, marketplace refresh and the product list. */
import {
  classifySealed, matchSealed, normalizeName, productName, productQuery, sealedCategory, sealedKindsForSet,
  type ProductKind, type SealedCandidate,
} from '@tcg/core';
import type { RawListing } from '@tcg/connectors';
import { product, sql, type Db } from '@tcg/db';
import type { ListingsConfig } from './config.js';
import { refreshQuery, type ProcessedListing } from './listings.js';

/** Create a product row for every set and kind the set is sold as. Idempotent; returns how many rows are new. */
export async function syncProducts(db: Db): Promise<number> {
  const sets = await db.execute<{ id: string; game_id: string; code: string; name: string }>(sql`select id, game_id, code, name from card_set`);
  const rows = sets.rows.flatMap((s) => sealedKindsForSet(s.code).map((kind) => {
    const name = productName(s.name, kind);
    return { gameId: s.game_id, setId: s.id, kind, name, nameNormalized: normalizeName(name), catalogKey: `sealed:${s.code}:${kind}` };
  }));
  if (!rows.length) return 0;
  const inserted = await db.insert(product).values(rows).onConflictDoNothing({ target: product.catalogKey }).returning({ id: product.id });
  return inserted.length;
}

export interface ProductBrief {
  id: string;
  kind: ProductKind;
  name: string;
  setId: string;
  setName: string;
  series: string | null;
  releaseDate: string | null;
  logoUrl: string | null;
  symbolUrl: string | null;
}

const toBrief = (r: Record<string, unknown>): ProductBrief => ({
  id: r.id as string,
  kind: r.kind as ProductKind,
  name: r.name as string,
  setId: r.set_id as string,
  setName: r.set_name as string,
  series: (r.series as string) ?? null,
  releaseDate: r.release_date ? String(r.release_date).slice(0, 10) : null,
  logoUrl: (r.logo_url as string) ?? null,
  symbolUrl: (r.symbol_url as string) ?? null,
});

const SELECT = sql`select p.id, p.kind, p.name, p.set_id, s.name as set_name, s.series, s.release_date, s.logo_url, s.symbol_url
  from ${product} p join card_set s on s.id = p.set_id`;

/** Products, newest sets first; `q` filters by name ("151 etb" works: every word must appear). */
export async function listProducts(db: Db, opts: { q?: string; kind?: ProductKind; limit?: number } = {}): Promise<ProductBrief[]> {
  const conds = [sql`true`];
  const words = normalizeName(opts.q ?? '').replace(/\betb\b/g, 'elite trainer box').split(/\s+/).filter(Boolean);
  for (const w of words) conds.push(sql`p.name_normalized like ${'%' + w.replace(/[%_]/g, '') + '%'}`);
  if (opts.kind) conds.push(sql`p.kind = ${opts.kind}`);
  const r = await db.execute<Record<string, unknown>>(sql`${SELECT}
    where ${sql.join(conds, sql` and `)}
    order by s.release_date desc nulls last, p.kind
    limit ${Math.min(opts.limit ?? 60, 200)}`);
  return r.rows.map(toBrief);
}

export async function getProduct(db: Db, id: string): Promise<ProductBrief | null> {
  const r = await db.execute<Record<string, unknown>>(sql`${SELECT} where p.id = ${id}`);
  return r.rows[0] ? toBrief(r.rows[0]) : null;
}

/** Products of one kind, as the sealed matcher wants them. */
async function sealedCandidates(db: Db, kind: ProductKind): Promise<SealedCandidate[]> {
  const r = await db.execute<{ id: string; set_name: string; series: string | null }>(sql`
    select p.id, s.name as set_name, s.series from ${product} p join card_set s on s.id = p.set_id where p.kind = ${kind}`);
  return r.rows.map((x) => ({ id: x.id, kind, setName: x.set_name, seriesBase: x.series != null && normalizeName(x.series) === normalizeName(x.set_name) }));
}

/** Pure step for one sealed search result: kind, decoy filter, language, product match. */
export function processSealedListing(raw: RawListing, kind: ProductKind, candidates: SealedCandidate[]): ProcessedListing {
  const cls = classifySealed(raw.title);
  const m = cls.kind === kind ? matchSealed(raw.title, kind, candidates) : { candidate: null, confidence: 0 };
  const usable = cls.exclusion === null && cls.language === 'en' && m.candidate != null;
  return {
    raw,
    cardId: null,
    productId: usable ? m.candidate!.id : null,
    matchConfidence: m.confidence,
    grader: null,
    grade: null,
    gradeKey: 'raw',
    gradeConfidence: 1,
    certNo: null,
    language: cls.language,
    exclusion: cls.exclusion ?? (cls.kind !== kind ? 'other_product' : null) ?? (m.candidate ? null : 'unmatched'),
  };
}

/** Fetch a product's listings from every marketplace whose cache is stale. */
export async function refreshProductListings(db: Db, cfg: ListingsConfig, productId: string, opts: { force?: boolean } = {}) {
  const p = await getProduct(db, productId);
  if (!p) return null;
  const candidates = await sealedCandidates(db, p.kind);
  return refreshQuery(db, cfg, productQuery(p.setName, p.kind), [], {
    force: opts.force,
    sealed: sealedCategory(p.kind),
    processSealed: (raw) => processSealedListing(raw, p.kind, candidates),
    searchedProducts: candidates.map((c) => c.id),
  });
}
