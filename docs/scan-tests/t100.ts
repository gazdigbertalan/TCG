import { createDb } from '@tcg/db';
import { matchImage } from '@tcg/services';
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
const D = new URL('../../../../docs/scan-tests', import.meta.url).pathname;
const { db, pool } = createDb(process.env.DATABASE_URL!);
const rows = readFileSync(`${D}/cards100/manifest.csv`, 'utf8').trim().split('\n').slice(1).map((l) => l.split(','));
const { readdirSync } = await import('node:fs');
const files = readdirSync(`${D}/cards100`).filter((x) => !x.endsWith('.csv'));
const ids = (await pool.query("select id, external_ids->>'tcgdex' t from card")).rows;
const byT = new Map(ids.map((r: any) => [r.t, r.id]));
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
async function variant(src: Buffer, kind: string) {
  const W = 448, H = Math.round((W * 88) / 63);
  const card = await sharp(src).resize(W, H, { fit: 'fill' }).toBuffer();
  if (kind === 'clean') return sharp(card).jpeg({ quality: 80 }).toBuffer();
  const ang = (rnd() - 0.5) * 10;
  const bg = { r: Math.floor(rnd() * 120), g: Math.floor(rnd() * 120), b: Math.floor(rnd() * 120), alpha: 1 };
  let img = sharp(card).rotate(ang, { background: bg });
  if (kind === 'photo') img = img.modulate({ brightness: 0.85, saturation: 0.9 }).blur(1.2);
  if (kind === 'dark') img = img.modulate({ brightness: 0.55, saturation: 0.7, hue: 15 }).gamma(1.6).blur(1.6);
  let buf = await img.toBuffer();
  const meta = await sharp(buf).metadata();
  if (kind === 'dark') {
    const glare = Buffer.from(`<svg width="${meta.width}" height="${meta.height}"><ellipse cx="${meta.width! * (0.3 + rnd() * 0.4)}" cy="${meta.height! * (0.3 + rnd() * 0.4)}" rx="${meta.width! * 0.25}" ry="${meta.height! * 0.12}" fill="white" fill-opacity="0.55"/></svg>`);
    buf = await sharp(buf).composite([{ input: glare, blend: 'screen' }]).toBuffer();
  }
  // frame crop like the app: card + ~12% margin, slightly off-centre
  const m = Math.round(W * 0.12);
  const ext = await sharp(buf).extend({ top: m, bottom: m, left: m, right: m, background: bg }).toBuffer();
  const em = await sharp(ext).metadata();
  const cw = Math.round(W * 1.12), ch = Math.round(H * 1.12);
  const left = Math.max(0, Math.round((em.width! - cw) / 2 + (rnd() - 0.5) * 30));
  const top = Math.max(0, Math.round((em.height! - ch) / 2 + (rnd() - 0.5) * 30));
  return sharp(ext).extract({ left, top, width: Math.min(cw, em.width! - left), height: Math.min(ch, em.height! - top) }).resize({ width: 448 }).jpeg({ quality: 65 }).toBuffer();
}
const { parseScanText } = await import('@tcg/core');
const txt = (r: string[]) => process.env.TEXT === 'full' ? parseScanText([r[1]!, r[3]!]) : process.env.TEXT === 'num' ? parseScanText([r[3]!]) : null;
const INNER = process.env.INNER === '1';
async function inner(b: Buffer) { if (!INNER) return b; const m = await sharp(b).metadata(); const w = Math.round(m.width! / 1.12), h = Math.round(m.height! / 1.12); return sharp(b).extract({ left: Math.round((m.width! - w) / 2), top: Math.round((m.height! - h) / 2), width: w, height: h }).toBuffer(); }
for (const kind of (process.env.KINDS ?? 'clean,photo,dark').split(',')) {
  let n = 0, ok = 0, in3 = 0, conf = 0, wc = 0; const miss: string[] = [];
  for (const r of rows) {
    if (r[6] !== 'ok') continue;
    const f = files.find((x) => x.startsWith(r[0]!.padStart(2, '0') + '-'));
    const want = byT.get(r[4]); if (!f || !want) { if (kind === 'clean') console.log('skip', r[0], r[1], r[4], !f ? 'nofile' : 'notInDb'); continue; }
    n++;
    const m = await matchImage(db, await variant(readFileSync(`${D}/cards100/${f}`), kind), txt(r), { limit: 3, framed: kind !== 'clean' });
    const idx = m.candidates.findIndex((c: any) => c.id === want);
    if (idx === 0) ok++; if (idx >= 0) in3++;
    if (m.confident) { conf++; if (idx !== 0) wc++; }
    if (idx !== 0) miss.push(`${r[0]} ${r[1]} (${r[3]}) → ${m.candidates.map((c: any) => `${c.name} ${c.set.name} ${c.number}`).slice(0, 2).join(' / ')}${idx > 0 ? ` [#${idx + 1}]` : ''}${m.confident ? ' !CONF' : ''}`);
  }
  console.log(`\n== ${kind}: top1 ${ok}/${n}, top3 ${in3}/${n}, confident ${conf}, wrong-confident ${wc}`);
  if (process.env.V) for (const s of miss) console.log('  ' + s);
}
await pool.end();
