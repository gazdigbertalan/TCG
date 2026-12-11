import sharp from 'sharp';
import { createDb, sql } from '@tcg/db';
import { embedImage, detectAllCards, warpQuad, scaleQuad } from '@tcg/services';
import { readFileSync, writeFileSync } from 'node:fs';
const O = process.env.OUT ?? '/tmp/multi';
const DET = Number(process.env.DET ?? 640);
const { db, pool } = createDb(process.env.DATABASE_URL!);
const truth: Record<string, string[]> = JSON.parse(readFileSync(`${O}/truth.json`, 'utf8'));
let tp = 0, total = 0, fp = 0, found = 0, nameTp = 0;
const names = new Map((await pool.query("select external_ids->>'tcgdex' t, name from card")).rows.map((r: any) => [r.t, r.name]));
for (const [f, want] of Object.entries(truth)) {
  if (process.env.ONLY && !f.startsWith(process.env.ONLY)) continue;
  // like the app: 1000 then 768 px wide
  const app = await sharp(await sharp(readFileSync(`${O}/${f}`)).resize({ width: 1000 }).jpeg({ quality: 90 }).toBuffer()).resize({ width: 768 }).jpeg({ quality: 80 }).toBuffer();
  const t0 = Date.now();
  const small = await sharp(app).resize({ width: DET, height: DET, fit: 'inside' }).greyscale().blur(1).raw().toBuffer({ resolveWithObject: true });
  const dets = detectAllCards({ w: small.info.width, h: small.info.height, data: small.data });
  const tDet = Date.now() - t0;
  const big = await sharp(app).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const s = big.info.width / small.info.width;
  const got: string[] = [];
  for (const d of dets) {
    const crops = [1, 0.96].map((k) => scaleQuad(d.quad.map((p) => ({ x: p.x * s, y: p.y * s })) as any, k));
    const vs = [];
    for (const q of crops) vs.push(`[${(await embedImage(await sharp(warpQuad({ w: big.info.width, h: big.info.height, data: big.data }, q, 252, 352), { raw: { width: 252, height: 352, channels: 3 } }).png().toBuffer())).join(',')}]`);
    const r = await db.execute<any>(sql`with q(v) as (values ${sql.join(vs.map((v) => sql`(${v}::vector)`), sql`, `)})
      select c.external_ids->>'tcgdex' t, max(1 - (e.v <=> q.v)) sim from q, lateral (select card_id, v from card_embedding order by v <=> q.v limit 5) e join card c on c.id = e.card_id group by 1 order by 2 desc limit 1`);
    const sim = Number(r.rows[0]?.sim ?? 0);
    if (process.env.V) console.log('   ', d.inferred ? 'inf' : 'det', sim.toFixed(3), r.rows[0]?.t, want.includes(r.rows[0]?.t) ? 'OK' : 'WRONG');
    if (sim < Number(process.env.MINSIM ?? 0) || (d.inferred && sim < Number(process.env.INFSIM ?? 0.8))) continue;
    got.push(r.rows[0]?.t);
  }
  const hit = want.filter((w) => got.includes(w)).length;
  // the same card printed again (Base Set → Legendary Collection, Base Set 2): the picture cannot tell them apart
  const gotNames = got.map((x) => names.get(x));
  const nameHit = want.filter((w) => gotNames.includes(names.get(w))).length;
  nameTp += nameHit;
  const extra = got.filter((g) => !want.includes(g)).length;
  tp += hit; total += want.length; fp += extra; found += dets.length;
  console.log(f, `cards ${want.length} detected ${dets.length} right ${hit} wrong ${extra} det ${tDet}ms`);
  // picture with the quads for a look
  const vis = Buffer.from(`<svg width="${small.info.width}" height="${small.info.height}">${dets.map((d) => `<polygon points="${d.quad.map((p) => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="${d.inferred ? 'cyan' : 'lime'}" stroke-width="3"/>`).join('')}</svg>`);
  await sharp(app).resize({ width: DET, height: DET, fit: 'inside' }).composite([{ input: vis }]).jpeg().toFile(`${O}/det-${f}`);
}
console.log(`TOTAL right ${tp}/${total} (same card name: ${nameTp}/${total}) wrong ${fp} detected ${found}`);
await pool.end();
