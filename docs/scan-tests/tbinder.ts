// Berci's 8 binder photos (binder8/, truth.json: card names per photo, duplicates counted): every card in each photo
import sharp from 'sharp';
import { createDb } from '@tcg/db';
import { detectAllCards, matchImageMulti } from '@tcg/services';
import { readFileSync, writeFileSync } from 'node:fs';
const S = new URL('../../../docs/scan-tests/binder8', import.meta.url).pathname;
const W = Number(process.env.W ?? 768);
const OUT = process.env.OUT;
const { db, pool } = createDb(process.env.DATABASE_URL!);
const truth: Record<string, string[]> = JSON.parse(readFileSync(`${S}/truth.json`, 'utf8'));
const norm = (n: string) => n.toLowerCase().replace(/\(.*?\)/g, '').replace(/\blv\.?\s*\d+\b/, '').replace(/[^a-z0-9]+/g, '');
let right = 0, all = 0, wrong = 0;
const rows: any[] = [];
for (const [f, want] of Object.entries(truth)) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(f)) continue;
  // like the app: 1000 px wide, then W
  const app = await sharp(await sharp(readFileSync(`${S}/${f}`)).rotate().resize({ width: 1000 }).jpeg({ quality: 90 }).toBuffer()).resize({ width: W }).jpeg({ quality: 80 }).toBuffer();
  const t0 = Date.now();
  const cards = await matchImageMulti(db, app, null, { limit: 3 });
  const ms = Date.now() - t0;
  const left = want.map(norm);
  let hit = 0;
  // the closest-looking cards claim their name first, so a weak look-alike does not take a sure card's place
  const order = cards.map((c, i) => i).sort((a, b) => (cards[b]!.similarity ?? 0) - (cards[a]!.similarity ?? 0));
  const okAt = new Set<number>();
  for (const i of order) {
    const j = left.indexOf(norm(cards[i]!.candidates[0]!.name));
    if (j >= 0) { left.splice(j, 1); okAt.add(i); }
  }
  const got = cards.map((c, idx) => {
    const top = c.candidates[0]!;
    const ok = okAt.has(idx);
    if (ok) hit++;
    const in3 = !ok && c.candidates.slice(1).some((x) => left.includes(norm(x.name)));
    return { name: `${top.name} – ${top.set.name} ${top.number}`, sim: c.similarity, ok, in3, sure: c.confident, lead: c.candidates[1] ? top.score - c.candidates[1].score : 1, alt: c.candidates.slice(1).map((x) => x.name) };
  });
  right += hit; all += want.length; wrong += got.filter((g) => !g.ok).length;
  rows.push({ f, want, got, missed: left, ms });
  console.log(`${f}: cards ${want.length}, found ${cards.length}, right ${hit}, wrong ${got.filter((g) => !g.ok).length}, ${ms} ms`);
  if (process.env.V) for (const g of got) console.log(`   ${g.ok ? 'OK ' : g.in3 ? '#23' : 'NO '} ${(g.sim ?? 0).toFixed(3)} lead ${g.lead.toFixed(3)} ${g.sure ? 'SURE' : ''} ${g.name}`);
  if (OUT) {
    const small = await sharp(app).resize({ width: 640, height: 640, fit: 'inside' }).greyscale().blur(1).raw().toBuffer({ resolveWithObject: true });
    const dets = detectAllCards({ w: small.info.width, h: small.info.height, data: small.data });
    const svg = `<svg width="${small.info.width}" height="${small.info.height}">${dets.map((d) => `<polygon points="${d.quad.map((p) => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="${d.inferred ? 'cyan' : 'lime'}" stroke-width="3"/>`).join('')}</svg>`;
    await sharp(app).resize({ width: 640, height: 640, fit: 'inside' }).composite([{ input: Buffer.from(svg) }]).jpeg().toFile(`${OUT}/det-${f}`);
  }
}
const gs = rows.flatMap((r) => r.got); console.log(`sure ${gs.filter((g: any) => g.sure).length}, sure but wrong ${gs.filter((g: any) => g.sure && !g.ok).length}`);
console.log(`TOTAL right ${right}/${all} (${Math.round((100 * right) / all)}%), wrong guesses ${wrong}`);
if (OUT) writeFileSync(`${OUT}/binder-results.json`, JSON.stringify(rows, null, 1));
await pool.end();
