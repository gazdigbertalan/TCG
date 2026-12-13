/**
 * Image-based card recognition: a photo of a card is turned into a CLIP image embedding and compared with the
 * embeddings of every catalog card (pgvector). Reads gold, holo and stylised cards that the text scanner cannot.
 * The photo is used only for this and never stored.
 */
import { sql, type Db } from '@tcg/db';
import type { ScanText } from '@tcg/core';
import { matchScan, type ScanCandidate, type ScanMatch } from './scan.js';
import { cardCandidates, detectAllCards, detectCards, fitToNeighbours, quadOverlap, snapToEdges, scaleQuad, underLabel, warpQuad, withGridGaps, type Detection, type Gray, type Quad } from './card-detect.js';

export const EMBED_MODEL = 'Xenova/clip-vit-base-patch32';

/** The picture models: the coarser B/32 (the first one) and the finer B/16 (better on small, glary cards). */
export const SCAN_MODELS = {
  b32: { id: EMBED_MODEL, table: 'card_embedding' },
  b16: { id: 'Xenova/clip-vit-base-patch16', table: 'card_embedding_b16' },
} as const;
export type ScanModelKey = keyof typeof SCAN_MODELS;
/** the model scans are matched with (SCAN_MODEL env); its table must hold the catalog's embeddings */
export const activeModel = (): ScanModelKey => (process.env.SCAN_MODEL === 'b16' ? 'b16' : 'b32');
/** the rows of one model's table (the B/32 table also says which model made each row) */
const modelRows = (k: ScanModelKey) => (k === 'b32' ? sql`${sql.raw(SCAN_MODELS.b32.table)} e where e.model = ${EMBED_MODEL}` : sql`${sql.raw(SCAN_MODELS[k].table)} e where true`);
const SIZE = 224;
const TEXT_WEIGHT = 0.03;
/** the picture decides alone at this similarity, when the next look-alike is at least IMAGE_GAP behind */
const IMAGE_SURE = 0.85;
const IMAGE_GAP = 0.015;

type Extractor = (img: unknown, opts?: object) => Promise<{ data: Float32Array | number[] }>;
const extractors = new Map<ScanModelKey, Promise<Extractor>>();
const idleTimers = new Map<ScanModelKey, ReturnType<typeof setTimeout>>();
/** the model is unloaded after this long without a scan, to keep the server's memory (and bill) low; the scanner asks for it (/scan/warm) when it opens */
const IDLE_MS = 10 * 60 * 1000;

async function loadExtractor(k: ScanModelKey): Promise<Extractor> {
  const t = await import('@huggingface/transformers');
  if (process.env.HF_CACHE_DIR) t.env.cacheDir = process.env.HF_CACHE_DIR;
  const pipe = await t.pipeline('image-feature-extraction', SCAN_MODELS[k].id, { dtype: 'q8' });
  return pipe as unknown as Extractor;
}

function getExtractor(k: ScanModelKey): Promise<Extractor> {
  let e = extractors.get(k);
  if (!e) {
    e = loadExtractor(k).catch((err) => { extractors.delete(k); throw err; });
    extractors.set(k, e);
  }
  const old = idleTimers.get(k);
  if (old) clearTimeout(old);
  const timer = setTimeout(async () => {
    const gone = extractors.get(k);
    extractors.delete(k);
    try { (await gone as unknown as { dispose?: () => Promise<void> })?.dispose?.(); } catch { /* already gone */ }
  }, IDLE_MS);
  timer.unref?.();
  idleTimers.set(k, timer);
  return e;
}

/**
 * The card picture as the model sees it: fitted whole (not cropped) into a square on a neutral background,
 * so the name bar and the number stay in, the same way for catalog images and photos.
 */
async function toModelInput(image: Buffer) {
  const sharp = (await import('sharp')).default;
  const { RawImage } = await import('@huggingface/transformers');
  const { data, info } = await sharp(image).rotate()
    .resize(SIZE, SIZE, { fit: 'contain', background: { r: 128, g: 128, b: 128 } })
    .removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return new RawImage(new Uint8ClampedArray(data), info.width, info.height, 3);
}

/** L2-normalised 512-dim embedding of a card picture (JPEG, PNG or WebP bytes). */
export async function embedImage(image: Buffer, k: ScanModelKey = activeModel()): Promise<number[]> {
  const ex = await getExtractor(k);
  const out = await ex(await toModelInput(image));
  const v = Array.from(out.data as ArrayLike<number>);
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}

const toVector = (v: number[]) => `[${v.map((x) => x.toFixed(6)).join(',')}]`;

/** catalog images are fetched small: the model only looks at 224 px */
export function embedImageUrl(url: string): string {
  return url.replace(/\/high\.(webp|png|jpg)$/, '/low.webp');
}

/**
 * Embed catalog cards that have no embedding yet (newest sets first). Re-runnable; returns how many were done.
 * Images that cannot be fetched are skipped and tried again next run.
 */
export async function embedMissingCards(db: Db, opts: { limit: number; concurrency?: number; model?: ScanModelKey; log?: { warn: (o: object, m: string) => void } }) {
  const k = opts.model ?? activeModel();
  const r = await db.execute<{ id: string; image_url: string }>(sql`
    select c.id, c.image_url from card c join card_set s on s.id = c.set_id
    where c.image_url is not null and not exists (select 1 from ${modelRows(k)} and e.card_id = c.id)
    order by s.release_date desc nulls last, c.id limit ${opts.limit}`);
  let done = 0, failed = 0;
  const queue = [...r.rows];
  const worker = async () => {
    for (let row = queue.shift(); row; row = queue.shift()) {
      try {
        let res = await fetch(embedImageUrl(row.image_url), { signal: AbortSignal.timeout(20_000) });
        // some cards have only the full-size picture
        if (res.status === 404 && embedImageUrl(row.image_url) !== row.image_url) res = await fetch(row.image_url, { signal: AbortSignal.timeout(20_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const v = await embedImage(Buffer.from(await res.arrayBuffer()), k);
        await db.execute(k === 'b32'
          ? sql`insert into card_embedding (card_id, model, v) values (${row.id}, ${EMBED_MODEL}, ${toVector(v)}::vector)
              on conflict (card_id) do update set model = excluded.model, v = excluded.v, created_at = now()`
          : sql`insert into ${sql.raw(SCAN_MODELS[k].table)} (card_id, v) values (${row.id}, ${toVector(v)}::vector)
              on conflict (card_id) do update set v = excluded.v, created_at = now()`);
        done++;
      } catch (e) {
        failed++;
        if (failed <= 5) opts.log?.warn({ cardId: row.id, err: e instanceof Error ? e.message : String(e) }, 'card embedding failed');
      }
    }
  };
  await Promise.all(Array.from({ length: opts.concurrency ?? 4 }, worker));
  return { done, failed, remaining: Math.max(0, r.rows.length - done) };
}

export interface ImageMatchOptions {
  limit?: number;
  /** the photo is the app's scan frame, which keeps a 12% margin around the card: compare only the card inside */
  framed?: boolean;
  /** already cut-out, upright pictures of the card (skips finding it in the picture) */
  crops?: Buffer[];
  /**
   * Rank by centred similarity: the catalog's mean picture is taken out of both sides first. Every CLIP embedding
   * of a card shares a big common part (the mean has length ~0.85), so plain cosine is crowded near the top and a
   * few "average-looking" cards (hubs) come up for every unclear photo. Small, glary binder cards need this.
   * The thresholds stay on plain cosine.
   */
  centred?: boolean;
  /** which picture model (default: the active one) */
  model?: ScanModelKey;
}

const PER_CROP = Number(process.env.PER_CROP ?? 12);
const EXACT = process.env.EXACT !== '0';
const FIT = process.env.FIT !== '0';
/** a same-named card this close in look is the same artwork reprinted: no "sure" without a read number */
const TWIN_GAP = 0.03;
/** centred ranking: "sure" when the plain similarity is at least this and the centred lead at least that */
const CENTRED_SURE_RAW = 0.88;
const CENTRED_SURE_GAP = 0.1;
/** how many plain-cosine neighbours per crop the centred ranking chooses from */
const CENTRED_NEAR = 100;

/** the catalog's mean embedding and its squared length; recomputed now and then (new cards barely move it) */
const meanCaches = new Map<ScanModelKey, { at: number; p: Promise<{ mu: string; m2: number }> }>();
function catalogMean(db: Db, k: ScanModelKey) {
  let meanCache = meanCaches.get(k);
  if (!meanCache || Date.now() - meanCache.at > 6 * 3600_000) {
    const p = db.execute<{ mu: string }>(sql`select avg(e.v)::text as mu from ${modelRows(k)}`).then((r) => {
      const mu = r.rows[0]!.mu;
      const v = JSON.parse(mu) as number[];
      return { mu, m2: v.reduce((a, x) => a + x * x, 0) };
    });
    meanCache = { at: Date.now(), p };
    meanCaches.set(k, meanCache);
    p.catch(() => { meanCaches.delete(k); });
  }
  return meanCache.p;
}

/** the app's frame crop is the card ×1.12: cut back to the card so background and tilt corners don't steer the match */
async function innerCard(image: Buffer): Promise<Buffer> {
  const sharp = (await import('sharp')).default;
  const img = sharp(image).rotate();
  const m = await img.metadata();
  const [W, H] = (m.orientation ?? 1) >= 5 ? [m.height!, m.width!] : [m.width!, m.height!];
  const w = Math.round(W / 1.12), h = Math.round(H / 1.12);
  return img.extract({ left: Math.round((W - w) / 2), top: Math.round((H - h) / 2), width: w, height: h }).toBuffer();
}

/** load the model ahead of the first scan (the first load downloads ~90 MB) */
export async function warmUpImageModel(k: ScanModelKey = activeModel()): Promise<void> {
  await getExtractor(k);
}

/**
 * Where the card is in the picture. A scan-frame shot is the card plus a 12% margin: just the inside.
 * A gallery picture (a photo on a stand, a slab, a screenshot) can have the card anywhere and at any size:
 * the card found by its edges, straightened; when none is found, card-shaped windows (the best-looking wins).
 */
async function cardCrops(image: Buffer, framed: boolean): Promise<Buffer[]> {
  if (framed) return [await innerCard(image)];
  const found = await detectedCards(image);
  return found.length ? found : windowCrops(image);
}

/** a found card must look at least this much like a card (edges on all sides, 63:88, large enough) */
const DETECT_MIN = 0.3;

/**
 * The card found in the picture by its edges, straightened (see card-detect): the best quad and a slightly
 * tighter copy. Other look-alike quads are left out (they only add chances for a wrong card to look good),
 * except the card inside a slab: when the best quad is the slab window, the card sits inside it under the
 * grading label, so its top margin is much larger than its other margins.
 */
async function detectedCards(image: Buffer): Promise<Buffer[]> {
  const sharp = (await import('sharp')).default;
  const base = sharp(image).rotate();
  const small = await base.clone().resize({ width: 400, height: 400, fit: 'inside' }).greyscale().blur(1).raw().toBuffer({ resolveWithObject: true });
  const dets = detectCards({ w: small.info.width, h: small.info.height, data: small.data }, 8);
  const best = dets[0];
  // a picture cut to the card's own 63:88 shape is the card itself (a scan, a catalog image, a tight crop): its
  // border is the card's edge, which the edge search cannot see (it would find an inner frame instead).
  // Phone photos are 3:4 or taller, so they are not taken for one.
  const cardShaped = Math.abs(Math.log(small.info.width / small.info.height / (63 / 88))) < 0.03;
  const slabCard = best && dets.slice(1).find((d) => d.score >= best.score * 0.5 && underLabel(best.quad, d.quad));
  if (cardShaped && !slabCard) return [await base.clone().toBuffer()];
  if (!best || best.score < DETECT_MIN) return [];
  // the quad as found and a little tighter (the found edge can sit on the sleeve or the shadow)
  const quads = [best, slabCard].filter((d) => !!d).flatMap((d) => [d.quad, scaleQuad(d.quad, 0.96)]);
  const big = await base.clone().resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const s = big.info.width / small.info.width;
  const rgb = { w: big.info.width, h: big.info.height, data: big.data };
  const W = 252, H = 352;
  return Promise.all(quads.map((q) => {
    const px = q.map((p) => ({ x: p.x * s, y: p.y * s })) as Quad;
    return sharp(warpQuad(rgb, px, W, H), { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
  }));
}

/** no card found: card-shaped windows at a few sizes and places, and the whole picture */
async function windowCrops(image: Buffer): Promise<Buffer[]> {
  const sharp = (await import('sharp')).default;
  const src = await sharp(image).rotate().resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true }).toBuffer();
  const { width: W, height: H } = await sharp(src).metadata() as { width: number; height: number };
  const out: Buffer[] = [src];
  const seen = new Set<string>();
  for (const hf of [0.95, 0.8, 0.65, 0.5, 0.38]) {
    let h = Math.round(H * hf), w = Math.round((h * 63) / 88);
    if (w > W) { w = W; h = Math.round((w * 88) / 63); }
    if (h > H) continue;
    for (const px of [0, 0.5, 1]) for (const py of [0, 0.25, 0.5, 0.75, 1]) {
      const left = Math.round((W - w) * px), top = Math.round((H - h) * py);
      const k = `${left},${top},${w}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(await sharp(src).extract({ left, top, width: w, height: h }).toBuffer());
    }
  }
  return out;
}

/**
 * Cards that look like the photo, best first. When OCR text came along, it breaks ties between look-alikes
 * (the same artwork in several sets, or several cards of one Pokémon).
 */
export async function matchImage(db: Db, image: Buffer, text: ScanText | null, o: ImageMatchOptions = {}): Promise<ScanMatch & { similarity?: number }> {
  const limit = o.limit ?? 3;
  const vs: string[] = [];
  const qmu: number[] = [];
  const k = o.model ?? activeModel();
  const mean = o.centred ? await catalogMean(db, k) : null;
  const muVec = mean ? (JSON.parse(mean.mu) as number[]) : null;
  for (const crop of o.crops ?? await cardCrops(image, !!o.framed)) {
    const v = await embedImage(crop, k);
    vs.push(toVector(v));
    qmu.push(muVec ? v.reduce((a, x, i) => a + x * muVec[i]!, 0) : 0);
  }
  const qv = sql.join(vs.map((v, i) => sql`(${v}::vector, ${qmu[i]}::float8)`), sql`, `);
  // text evidence (name, number, set size): its cards join the race even when the picture alone ranks them low
  const textScores = new Map<string, ScanCandidate>();
  if (text && (text.names.length || text.number)) {
    for (const c of (await matchScan(db, text, 12)).candidates) textScores.set(c.id, c);
  }
  const textIds = [...textScores.keys()];
  const query = sql`
    with q(v, qmu) as (values ${qv}),
    near as (
      (select x.card_id from q, lateral (
        select e.card_id from ${modelRows(k)} order by e.v <=> q.v limit ${o.centred ? CENTRED_NEAR : vs.length > 1 ? PER_CROP : 40}) x)
      ${textIds.length ? sql`union select unnest(array[${sql.join(textIds.map((id) => sql`${id}::uuid`), sql`, `)}])` : sql``}
    ),
    sims as (
      select n.card_id, max(1 - (e.v <=> q.v)) as raw,
             ${mean ? sql`max(((1 - (e.v <=> q.v)) - q.qmu + (e.v <#> ${mean.mu}::vector) + ${mean.m2}::float8)
               / (sqrt(1 - 2 * q.qmu + ${mean.m2}::float8) * sqrt(1 + 2 * (e.v <#> ${mean.mu}::vector) + ${mean.m2}::float8)))` : sql`max(1 - (e.v <=> q.v))`} as sim
      from (select distinct card_id from near) n
      join ${sql.raw(SCAN_MODELS[k].table)} e on e.card_id = n.card_id ${k === 'b32' ? sql`and e.model = ${EMBED_MODEL}` : sql``} cross join q group by n.card_id
    )
    select sims.sim, sims.raw, c.id, c.name, c.number, c.rarity, c.image_url,
           s.id as set_id, s.name as set_name, s.code as set_code, s.official_count, s.release_date, s.series,
           hint.value as hint_value, hint.currency as hint_currency, hint.source as hint_source
    from (select distinct card_id from near) n join card c on c.id = n.card_id join card_set s on s.id = c.set_id
    left join sims on sims.card_id = c.id
    left join lateral (
      select rp.value, rp.currency, rp.source from reference_price rp
      where rp.card_id = c.id and rp.grade_key = 'raw' and rp.source = 'cardmarket' and rp.price_type = 'trend'
      order by rp.as_of_date desc, (rp.variant = 'normal' or rp.variant = 'holo') desc limit 1
    ) hint on true`;
  // centred ranking looks further down the plain-cosine list: the index returns at most ef_search rows per crop
  // exact nearest neighbours: the approximate index can pass over the best match (it lost Victini SVP 208, the
  // closest card by far, once 750 cards were added); ~20 000 vectors are quick to scan in full. The multi-card
  // (centred) search already looks 100 deep and gains nothing from it, but it would cost 3-4 s per binder page
  const r = await db.transaction(async (tx) => {
    if (EXACT && !o.centred) await tx.execute(sql`set local enable_indexscan = off`);
    else await tx.execute(sql`set local hnsw.ef_search = ${sql.raw(String(o.centred ? CENTRED_NEAR : Math.max(40, PER_CROP)))}`);
    return tx.execute<Record<string, unknown>>(query);
  });
  if (!r.rows.length) return text ? matchScan(db, text, limit) : { candidates: [], confident: false };

  // a card with no picture (so no embedding) found by its text: a little below the best look, so the text decides
  const bestSim = Math.max(0, ...r.rows.filter((x) => x.sim != null).map((x) => Number(x.sim)));
  const scored = r.rows.map((x) => {
    const sim = x.sim == null ? bestSim - 0.03 : Number(x.sim);
    const t = textScores.get(x.id as string);
    const cand: ScanCandidate = {
      id: x.id as string, name: x.name as string, number: x.number as string,
      rarity: (x.rarity as string) ?? null, imageUrl: (x.image_url as string) ?? null,
      set: {
        id: x.set_id as string, name: x.set_name as string, code: x.set_code as string,
        officialCount: (x.official_count as number) ?? null,
        releaseDate: x.release_date ? String(x.release_date).slice(0, 10) : null, series: (x.series as string) ?? null,
      },
      priceHint: x.hint_value != null ? { value: Number(x.hint_value), currency: String(x.hint_currency).trim(), source: x.hint_source as string } : null,
      score: 0, numberMatch: !!t?.numberMatch, totalMatch: !!t?.totalMatch, nameScore: t?.nameScore,
    };
    // image similarity leads; text adds up to 0.12 (name + number + set size), enough to lift the right card over
    // look-alikes and to pull a card the photo matches poorly (gold, glare) up when its name was read
    // a number whose read set size is another set's ("23/99" for MEP 023) is a misread: here the picture decides
    const misreadNumber = !!t?.numberMatch && !!text?.setTotal && !t.totalMatch;
    const tScore = (t?.score ?? 0) - (misreadNumber ? 1 : 0);
    cand.score = Math.round((sim + Math.min(tScore, 6) * TEXT_WEIGHT) * 1000) / 1000;
    return { cand, sim, seen: x.sim != null, raw: x.raw == null ? 0 : Number(x.raw) };
  }).sort((a, b) => b.cand.score - a.cand.score);

  // a clear picture match is not overruled by the text: when the best-looking card stands out (similar enough and
  // ahead of the next look-alike), it leads; the text only decides between near look-alikes or a weak picture
  // (OCR fragments like "charizard" for "Mega Charizard X ex" otherwise pull in the wrong card)
  const byLook = r.rows.filter((x) => x.sim != null).map((x) => ({ id: x.id as string, sim: Number(x.sim) })).sort((p, q) => q.sim - p.sim);
  const [l1, l2] = byLook;
  // The text overrules the picture only with a read card number, or with a name that does not fit the best-looking
  // card at all. A name fragment that fits it ("charizard" read off "Mega Charizard X ex") confirms the picture.
  const simple = (n: string) => ` ${n.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const names = text?.names ?? [];
  // a read number counts only when the read set size (if any) fits too: "23/99" is not MEP Black Star Promos 023
  const numberFits = (c: ScanCandidate) => c.numberMatch && (!text?.setTotal || !!c.totalMatch);
  // name, number and set size all read and all fitting one card is the text at its surest: that card leads even
  // when its picture looks unlike the photo (a gold or holo card whose catalog picture is a flat render)
  if (text?.setTotal && !numberFits(scored[0]!.cand)) {
    const i = scored.findIndex((x) => numberFits(x.cand) && x.cand.totalMatch && (x.cand.nameScore ?? 0) >= 0.6);
    if (i > 0) scored.unshift(...scored.splice(i, 1));
  }
  if (l1 && l1.sim >= IMAGE_SURE && !numberFits(scored[0]!.cand)) {
    const look = simple(String(r.rows.find((x) => x.id === l1.id)!.name)).replace(/ m /, ' mega ');
    const fits = !names.length || names.some((n) => look.includes(simple(n)));
    const clear = !l2 || l1.sim - l2.sim >= IMAGE_GAP;
    if (fits || (clear && !names.some((n) => simple(String(scored[0]!.cand.name)) === simple(n)))) {
      const i = scored.findIndex((x) => x.cand.id === l1.id);
      if (i > 0) scored.unshift(...scored.splice(i, 1));
    }
  }

  if (o.centred) {
    // ranked by centred similarity (and text, if any); "sure" needs a close plain match and a clear lead
    const [c1, c2] = scored;
    const lead = c2 ? c1!.cand.score - c2.cand.score : 1;
    const sure = !!c1 && c1.seen && c1.raw >= CENTRED_SURE_RAW && lead >= CENTRED_SURE_GAP;
    return { candidates: scored.slice(0, limit).map((x) => x.cand), confident: sure, similarity: c1?.raw };
  }
  const [a, b] = scored;
  // confident: the photo clearly looks like one card, or it looks like it and the text agrees
  const gap = b ? a!.cand.score - b.cand.score : 1;
  // never for a card without a picture: its "similarity" is only a stand-in, nothing was compared
  // nor when another printing of the same card looks nearly the same (a reprint of the same artwork: Base Set and
  // Base Set 2 Pikachu), unless the read number tells them apart
  const twin = !!a && scored.some((x) => x !== a && x.seen && simple(x.cand.name) === simple(a.cand.name) && a.sim - x.sim < TWIN_GAP
    && !(numberFits(a.cand) && !numberFits(x.cand)));
  const confident = !!a && a.seen && !twin && ((a.sim >= 0.9 && gap >= 0.02) || (a.sim >= 0.8 && numberFits(a.cand) && gap >= 0.015));
  return { candidates: scored.slice(0, limit).map((s) => s.cand), confident, similarity: a?.sim };
}

export interface MultiCardMatch extends ScanMatch {
  similarity?: number;
  /** where the card is in the picture: corners top-left, top-right, bottom-right, bottom-left, as 0–1 of its size */
  quad: { x: number; y: number }[];
}

/**
 * Puzzle-piece cards (V-UNION: four cards make one picture; LEGEND: two halves): each shows a fragment of a bigger
 * picture with an unusual frame, and unclear cut-outs (glare, small binder cards) drift to them in both models.
 */
const isPiece = (name: string) => /\bV-UNION\b|\bLEGEND\b/i.test(name);
// 8 binder photos: 114 → 116 of 124; the 45 piece cards themselves (plain, hazy, dark, heavy haze): unchanged
const PIECE_PENALTY = 0.04;

/**
 * Cards laid edge to edge (on a table, no pockets between them): the median gap between a card and its right-hand
 * neighbour is ~0 (measured: 0.3% of a card's width), against 3-30% between binder pockets. Their edges cannot
 * tell the cards apart (the line under each artwork makes a half-and-half quad as card-shaped as a real one).
 */
function laidEdgeToEdge(ds: Detection[]): boolean {
  const gaps: number[] = [];
  for (const a of ds) {
    const aw = a.quad[1].x - a.quad[0].x, ah = a.quad[3].y - a.quad[0].y, acy = (a.quad[0].y + a.quad[2].y) / 2;
    let best = Infinity;
    for (const b of ds) {
      if (b === a || Math.abs((b.quad[0].y + b.quad[2].y) / 2 - acy) > ah * 0.4 || Math.min(b.quad[0].x, b.quad[3].x) <= a.quad[0].x) continue;
      best = Math.min(best, (Math.min(b.quad[0].x, b.quad[3].x) - Math.max(a.quad[1].x, a.quad[2].x)) / aw);
    }
    if (best < Infinity) gaps.push(best);
  }
  if (gaps.length < 4) return false;
  gaps.sort((x, y) => x - y);
  return gaps[Math.floor(gaps.length / 2)]! < EDGE_TO_EDGE_GAP;
}
const EDGE_TO_EDGE_GAP = 0.015;

/**
 * Cards the edge search passed over (piles of the same card a little askew make double edges, and the clearer
 * piles crowd the others out): candidate quads apart from every card found, of a card's size, that clearly look
 * like a card are added. Places where a card was found are not touched, so a binder page stays as it was; an
 * empty pocket shows no card, so nothing is made up there.
 */
async function withMissedCards(db: Db, image: Buffer, g: Gray, found: Detection[]): Promise<Detection[]> {
  const real = found.filter((d) => !d.inferred);
  if (!real.length) return found;
  const areas = real.map((d) => d.area).sort((a, b) => a - b);
  const median = areas[Math.floor(areas.length / 2)]!;
  const cands = cardCandidates(g, 60).filter((c) => c.area >= median * 0.6 && c.area <= median * 1.6
    && !found.some((d) => quadOverlap(d.quad, c.quad) > 0.3));
  if (!cands.length) return found;
  const sharp = (await import('sharp')).default;
  const big = await sharp(image).rotate().resize({ width: MULTI_PX, height: MULTI_PX, fit: 'inside', withoutEnlargement: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const s = big.info.width / g.w;
  const rgb = { w: big.info.width, h: big.info.height, data: big.data };
  const scored: { d: Detection; sim: number }[] = [];
  for (const d of cands) {
    const px = scaleQuad(d.quad, 0.96).map((p) => ({ x: p.x * s, y: p.y * s })) as Quad;
    const crop = await sharp(warpQuad(rgb, px, 252, 352), { raw: { width: 252, height: 352, channels: 3 } }).png().toBuffer();
    const q = toVector(await embedImage(crop, 'b32'));
    const r = await db.execute<{ sim: number }>(sql`select 1 - (e.v <=> ${q}::vector) as sim from ${modelRows('b32')} order by e.v <=> ${q}::vector limit 1`);
    scored.push({ d, sim: Number(r.rows[0]?.sim ?? 0) });
  }
  scored.sort((a, b) => b.sim - a.sim);
  const added: Detection[] = [];
  for (const { d, sim } of scored) {
    if (sim < MISSED_MIN) break;
    if (![...real, ...added].some((o) => quadOverlap(o.quad, d.quad) > 0.3)) added.push(d);
  }
  return added.length ? withGridGaps([...real, ...added], g) : found;
}
/** a card the edge search passed over must look at least this much like a card (as a grid-inferred one) */
const MISSED_MIN = 0.85;

/**
 * The cards of a picture chosen by how card-like each candidate cut-out looks (its best plain similarity to any
 * catalog card), not by its edges: a half-and-half quad looks like no card. Only for cards laid edge to edge;
 * in a binder the edges choose better (glary pocket cut-outs can look like some card anyway).
 */
async function cardsByLook(db: Db, image: Buffer, g: Gray): Promise<Detection[]> {
  const sharp = (await import('sharp')).default;
  const cands = cardCandidates(g, 60);
  if (!cands.length) return [];
  const big = await sharp(image).rotate().resize({ width: MULTI_PX, height: MULTI_PX, fit: 'inside', withoutEnlargement: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const s = big.info.width / g.w;
  const rgb = { w: big.info.width, h: big.info.height, data: big.data };
  const scored: { d: Detection; sim: number }[] = [];
  for (const d of cands) {
    const px = scaleQuad(d.quad, 0.96).map((p) => ({ x: p.x * s, y: p.y * s })) as Quad;
    const crop = await sharp(warpQuad(rgb, px, 252, 352), { raw: { width: 252, height: 352, channels: 3 } }).png().toBuffer();
    const q = toVector(await embedImage(crop, 'b32'));
    const r = await db.execute<{ sim: number }>(sql`select 1 - (e.v <=> ${q}::vector) as sim from ${modelRows('b32')} order by e.v <=> ${q}::vector limit 1`);
    scored.push({ d, sim: Number(r.rows[0]?.sim ?? 0) });
  }
  scored.sort((a, b) => b.sim - a.sim);
  const out: Detection[] = [];
  for (const { d, sim } of scored) {
    if (sim < MULTI_MIN) break;
    if (!out.some((o) => quadOverlap(o.quad, d.quad) > 0.3)) out.push(d);
  }
  return withGridGaps(out, g);
}

/** whether a model's table holds (nearly) the whole catalog; checked now and then */
const fullCache = new Map<ScanModelKey, { at: number; p: Promise<boolean> }>();
function modelReady(db: Db, k: ScanModelKey): Promise<boolean> {
  const c = fullCache.get(k);
  if (c && Date.now() - c.at < 3600_000) return c.p;
  const p = db.execute<{ n: string; all: string }>(sql`
    select (select count(*) from ${sql.raw(SCAN_MODELS[k].table)})::text as n, (select count(*) from card where image_url is not null)::text as all`)
    .then((r) => Number(r.rows[0]!.n) >= Number(r.rows[0]!.all) * 0.9).catch(() => false);
  fullCache.set(k, { at: Date.now(), p });
  return p;
}

/**
 * One cut-out card matched by both picture models together (centred similarity of each, added): the coarse B/32
 * and the fine B/16 make different mistakes, and together they are right far more often than either (8 binder
 * photos, 124 cards: B/32 81%, B/16 73%, both 92%). Without the B/16 catalog, the B/32 match alone.
 * "Sure" stays the B/32 rule, and only when both agree on the card.
 */
/**
 * How much one cut-out card looks like each of the given catalog cards: plain cosine of each model, added (the B/16
 * only when its catalog is complete). Used when the card's own text names it and the picture only picks the printing.
 */
export async function similarityTo(db: Db, image: Buffer, ids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!ids.length) return out;
  const models: ScanModelKey[] = (await modelReady(db, 'b16')) ? ['b32', 'b16'] : ['b32'];
  for (const k of models) {
    const v = toVector(await embedImage(image, k));
    const r = await db.execute<{ id: string; sim: number }>(sql`
      select e.card_id as id, 1 - (e.v <=> ${v}::vector) as sim from ${sql.raw(SCAN_MODELS[k].table)} e
      where e.card_id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}) ${k === 'b32' ? sql`and e.model = ${EMBED_MODEL}` : sql``}`);
    for (const x of r.rows) out.set(x.id, (out.get(x.id) ?? 0) + Number(x.sim));
  }
  return out;
}

/** Counts behind the picture matching, for a health check: catalog cards with a picture, and each model's rows. */
/** the largest tables (with their indexes and dead rows), MB */
async function largestTables(db: Db): Promise<Record<string, string>> {
  const r = await db.execute<{ name: string; bytes: string; live: string | null; dead: string | null }>(sql`
    select c.relname as name, pg_total_relation_size(c.oid)::text as bytes, st.n_live_tup::text as live, st.n_dead_tup::text as dead
    from pg_class c join pg_namespace n on n.oid = c.relnamespace left join pg_stat_user_tables st on st.relid = c.oid
    where n.nspname = 'public' and c.relkind = 'r' order by pg_total_relation_size(c.oid) desc limit 8`);
  // MB, and the rows in use / dead (deleted or updated, waiting for VACUUM)
  return Object.fromEntries(r.rows.map((x) => [x.name, `${Math.round(Number(x.bytes) / 1e6)} MB, ${x.live ?? '?'} live / ${x.dead ?? '?'} dead`]));
}

export async function scanModelStatus(db: Db) {
  const r = (await db.execute<{ pictures: string; b32: string; b16: string; cards: string; attacks: string; cm_fixed: string; db_bytes: string; debug_bytes: string }>(sql`
    select (select count(*) from card where image_url is not null)::text as pictures,
           (select count(*) from card_embedding)::text as b32, (select count(*) from card_embedding_b16)::text as b16,
           (select count(*) from card)::text as cards,
           (select count(*) from card where enriched_at >= ${process.env.ATTACKS_SINCE ?? '2026-12-12T23:00:00Z'}::timestamptz)::text as attacks,
           (select count(*) from card where external_ids ? 'cardmarketFixed')::text as cm_fixed,
           pg_database_size(current_database())::text as db_bytes,
           (select pg_total_relation_size('scan_debug'))::text as debug_bytes`)).rows[0]!;
  const pictures = Number(r.pictures), b32 = Number(r.b32), b16 = Number(r.b16);
  // cards whose HP and attack names are loaded (the detail fetched since they are saved), of all cards
  return { pictures, b32, b16, b16Used: b16 >= pictures * 0.9, attacksLoaded: Number(r.attacks), cards: Number(r.cards), cardmarketFixed: Number(r.cm_fixed),
    // the database's size and the test pictures' share, MB (a plan with little storage can fill up)
    dbMb: Math.round(Number(r.db_bytes) / 1e6), debugPicturesMb: Math.round(Number(r.debug_bytes) / 1e6),
    largestTablesMb: await largestTables(db) };
}

export async function matchBoth(db: Db, image: Buffer, crops: Buffer[], limit: number) {
  const a = await matchImage(db, image, null, { limit: 60, crops, centred: true, model: 'b32' });
  if (process.env.NO_B16 === '1' || !(await modelReady(db, 'b16'))) return { ...a, candidates: a.candidates.slice(0, limit) };
  const b = await matchImage(db, image, null, { limit: 60, crops, centred: true, model: 'b16' });
  const sa = new Map(a.candidates.map((c) => [c.id, c.score])), sb = new Map(b.candidates.map((c) => [c.id, c.score]));
  // a card only one model put in its list gets the other model's lowest listed score
  const minA = Math.min(...sa.values()), minB = Math.min(...sb.values());
  const cards = new Map([...a.candidates, ...b.candidates].map((c) => [c.id, c]));
  const ranked = [...cards.values()]
    .map((c) => ({ ...c, score: Math.round(((sa.get(c.id) ?? minA) + (sb.get(c.id) ?? minB) - (isPiece(c.name) ? PIECE_PENALTY : 0)) * 1000) / 1000 }))
    .sort((x, y) => y.score - x.score);
  return { ...a, candidates: ranked.slice(0, limit), confident: a.confident && a.candidates[0]?.id === ranked[0]?.id };
}

/** a card the grid suggested (none found by its edges there) counts only when it looks this much like a card
 * (0.8 let an empty binder pocket through; 0.85: binder8 unchanged, binder10 the empty pocket stays empty) */
const INFERRED_MIN = 0.85;
/** a found card that looks less like any catalog card than this is not a card (a page edge, a label) */
const MULTI_MIN = 0.75;
/** binder pages: the cards are cut out at up to this many pixels (2048: binder sets 80→88%, 83→89%, 92→95%, twice the sure ones, none wrong; the app sends 2048 px) */
const MULTI_PX = Number(process.env.MULTI_PX ?? 2048);
/** a card found by clear edges (detection score at least this) stays in the list down to this similarity */
const KEEP_SCORE = Number(process.env.KEEP_SCORE ?? 0.5);
const KEEP_MIN = Number(process.env.KEEP_MIN ?? 0.6);

/**
 * Every card in a picture of several (a binder page, cards laid out on a table), in reading order, each matched by
 * how it looks. The text read off such a picture cannot be told apart card by card, so it is only used when the
 * picture turns out to hold one card (then this is the single gallery-picture match).
 */
export async function matchImageMulti(db: Db, image: Buffer, text: ScanText | null, o: { limit?: number } = {}): Promise<MultiCardMatch[]> {
  const sharp = (await import('sharp')).default;
  const base = sharp(image).rotate();
  const small = await base.clone().resize({ width: 640, height: 640, fit: 'inside' }).greyscale().blur(1).raw().toBuffer({ resolveWithObject: true });
  const W = small.info.width, H = small.info.height;
  const gray = { w: W, h: H, data: small.data };
  const found = detectAllCards(gray);
  const dets = laidEdgeToEdge(found.filter((d) => !d.inferred)) ? await cardsByLook(db, image, gray)
    : snapToEdges(FIT ? fitToNeighbours(await withMissedCards(db, image, gray, found)) : await withMissedCards(db, image, gray, found), gray);
  const norm = (q: Quad) => q.map((p) => ({ x: Math.round((p.x / W) * 1000) / 1000, y: Math.round((p.y / H) * 1000) / 1000 }));
  if (dets.filter((d) => !d.inferred).length <= 1) {
    const m = await matchImage(db, image, text, { limit: o.limit, framed: false });
    return [{ ...m, quad: dets[0] ? norm(dets[0].quad) : [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }] }];
  }
  const big = await base.clone().resize({ width: MULTI_PX, height: MULTI_PX, fit: 'inside', withoutEnlargement: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const s = big.info.width / W;
  const rgb = { w: big.info.width, h: big.info.height, data: big.data };
  // reading order: rows (centres within half a card height) top to bottom, left to right in a row
  const cy = (q: Quad) => (q[0].y + q[1].y + q[2].y + q[3].y) / 4, cx = (q: Quad) => (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
  const h = dets.map((d) => Math.abs(d.quad[3].y - d.quad[0].y)).sort((a, b) => a - b)[Math.floor(dets.length / 2)]!;
  dets.sort((a, b) => (Math.abs(cy(a.quad) - cy(b.quad)) < h / 2 ? cx(a.quad) - cx(b.quad) : cy(a.quad) - cy(b.quad)));
  const out: MultiCardMatch[] = [];
  for (const d of dets) {
    const crops = await Promise.all([1, 0.96, 0.92].map((f) => scaleQuad(d.quad, f)).map((q) => {
      const px = q.map((p) => ({ x: p.x * s, y: p.y * s })) as Quad;
      return sharp(warpQuad(rgb, px, 252, 352), { raw: { width: 252, height: 352, channels: 3 } }).png().toBuffer();
    }));
    const m = await matchBoth(db, image, crops, o.limit ?? 3);
    // a card the edges found clearly is kept even when glare makes it look unlike every catalog card (an Articuno
    // in a shiny sleeve was dropped): it is listed to check, never "sure". Only weak finds must look like a card.
    const sim = m.similarity ?? 0;
    if (d.inferred ? sim < INFERRED_MIN : sim < MULTI_MIN && !(d.score >= KEEP_SCORE && sim >= KEEP_MIN)) continue;
    out.push({ ...m, quad: norm(d.quad) });
  }
  return out;
}

