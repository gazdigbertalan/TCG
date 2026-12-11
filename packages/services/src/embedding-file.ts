/**
 * Catalog embeddings as a file, so a server does not have to compute ~20 000 of them itself: they are made once
 * (anywhere), written here, shipped with the code, and loaded into the database when the worker starts.
 *
 * Format (gzip): "TCGE1\n", a JSON header line {model, dim, count}, then per card: u16 key length, the card's
 * catalog key (UTF-8, e.g. "tcgdex:sv03.5-151"), and dim int16 values (the unit vector × 32767).
 */
import { gunzipSync, gzipSync } from 'node:zlib';
import { sql, type Db } from '@tcg/db';
import { SCAN_MODELS, type ScanModelKey } from './visual-scan.js';

const MAGIC = 'TCGE1\n';

export function encodeEmbeddings(model: string, rows: { key: string; v: number[] }[]): Buffer {
  const dim = rows[0]?.v.length ?? 512;
  const parts: Buffer[] = [Buffer.from(MAGIC), Buffer.from(`${JSON.stringify({ model, dim, count: rows.length })}\n`)];
  for (const r of rows) {
    const key = Buffer.from(r.key, 'utf8');
    const b = Buffer.alloc(2 + key.length + dim * 2);
    b.writeUInt16LE(key.length, 0);
    key.copy(b, 2);
    for (let i = 0; i < dim; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(r.v[i]! * 32767))), 2 + key.length + i * 2);
    parts.push(b);
  }
  return gzipSync(Buffer.concat(parts), { level: 9 });
}

export function decodeEmbeddings(file: Buffer): { model: string; rows: { key: string; v: Float32Array }[] } {
  const buf = gunzipSync(file);
  if (buf.subarray(0, MAGIC.length).toString() !== MAGIC) throw new Error('not an embedding file');
  const nl = buf.indexOf(10, MAGIC.length);
  const head = JSON.parse(buf.subarray(MAGIC.length, nl).toString()) as { model: string; dim: number; count: number };
  // Float32Array: ~20 000 × 512 values stay ~40 MB instead of ~80 MB of plain numbers while loading
  const rows: { key: string; v: Float32Array }[] = [];
  let p = nl + 1;
  for (let n = 0; n < head.count; n++) {
    const len = buf.readUInt16LE(p);
    const key = buf.subarray(p + 2, p + 2 + len).toString('utf8');
    p += 2 + len;
    const v = new Float32Array(head.dim);
    let norm = 0;
    for (let i = 0; i < head.dim; i++) { v[i] = buf.readInt16LE(p + i * 2) / 32767; norm += v[i]! * v[i]!; }
    p += head.dim * 2;
    const s = Math.sqrt(norm) || 1;
    for (let i = 0; i < head.dim; i++) v[i]! /= s;
    rows.push({ key, v });
  }
  return { model: head.model, rows };
}

/** All of a model's catalog embeddings, keyed by catalog key (for writing the file). */
export async function exportEmbeddings(db: Db, k: ScanModelKey): Promise<Buffer> {
  const r = await db.execute<{ key: string; v: string }>(sql`
    select c.catalog_key as key, e.v::text as v from ${sql.raw(SCAN_MODELS[k].table)} e join card c on c.id = e.card_id order by c.catalog_key`);
  return encodeEmbeddings(SCAN_MODELS[k].id, r.rows.map((x) => ({ key: x.key, v: JSON.parse(x.v) as number[] })));
}

/**
 * Load a file's embeddings for the cards that have none yet in that model's table (cards not in the catalog are
 * skipped). Cheap when the table is already full: one count, then nothing.
 */
export async function importEmbeddings(db: Db, k: ScanModelKey, file: Buffer, log?: { info: (o: object, m: string) => void }) {
  const { model, rows } = decodeEmbeddings(file);
  if (model !== SCAN_MODELS[k].id) throw new Error(`embedding file is for ${model}, not ${SCAN_MODELS[k].id}`);
  if (k === 'b32') throw new Error('the B/32 table is filled by the embed job');
  const table = sql.raw(SCAN_MODELS[k].table);
  const have = Number((await db.execute<{ n: string }>(sql`select count(*)::text as n from ${table}`)).rows[0]!.n);
  if (have >= rows.length) return { loaded: 0, have };
  const ids = new Map((await db.execute<{ id: string; key: string }>(sql`select id, catalog_key as key from card`)).rows.map((x) => [x.key, x.id]));
  let loaded = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500).flatMap((r) => (ids.has(r.key) ? [sql`(${ids.get(r.key)}::uuid, ${`[${Array.from(r.v, (x) => x.toFixed(6)).join(',')}]`}::vector)`] : []));
    if (!chunk.length) continue;
    const res = await db.execute(sql`insert into ${table} (card_id, v) values ${sql.join(chunk, sql`, `)} on conflict (card_id) do nothing`);
    loaded += res.rowCount ?? 0;
  }
  log?.info({ model, loaded, inFile: rows.length }, 'catalog embeddings loaded from file');
  return { loaded, have };
}
