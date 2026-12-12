// Berci's 8 binder photos (binder8/, truth.json: card names per photo, duplicates counted): every card in each photo
import sharp from 'sharp';
import { createDb } from '@tcg/db';
import { detectAllCards, matchImageMulti } from '@tcg/services';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const S = new URL(`../../../docs/scan-tests/${process.env.SET ?? 'binder8'}`, import.meta.url).pathname;
const W = Number(process.env.W ?? 768);
const OUT = process.env.OUT;
const { db, pool } = createDb(process.env.DATABASE_URL!);
const truthRaw: Record<string, string[]> = JSON.parse(readFileSync(`${S}/truth.json`, 'utf8'));
// an entry may name the exact printing too: "Name#setcode#number" (binder-fb); then the printing is scored as well
const exactOf: Record<string, ([string, string] | null)[]> = {};
const truth: Record<string, string[]> = Object.fromEntries(Object.entries(truthRaw).map(([f, list]) => {
  exactOf[f] = list.map((e) => { const p = e.split('#'); return p.length === 3 ? [p[1]!, p[2]!] as [string, string] : null; });
  return [f, list.map((e) => e.split('#')[0]!)];
}));
let exact1 = 0, exact3 = 0, exactAll = 0;
// Japanese cards (places in truth.json, 0-based): the catalog is English, so they are reported apart, not in the main result
const jp: Record<string, number[]> = existsSync(`${S}/japanese.json`) ? JSON.parse(readFileSync(`${S}/japanese.json`, 'utf8')) : {};
let jpRight = 0, jpAll = 0, jpTop3 = 0;
const norm = (n: string) => n.toLowerCase().replace(/\(.*?\)/g, '').replace(/\blv\.?\s*\d+\b/, '').replace(/[^a-z0-9]+/g, '');
let right = 0, all = 0, wrong = 0;
const rows: any[] = [];
for (const [f, want] of Object.entries(truth)) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(f)) continue;
  // like the app: max(1000, W) px wide, then W
  const app = await sharp(await sharp(readFileSync(`${S}/${f}`)).rotate().resize({ width: Math.max(1000, W) }).jpeg({ quality: 90 }).toBuffer()).resize({ width: W }).jpeg({ quality: 80 }).toBuffer();
  const t0 = Date.now();
  const cards = await matchImageMulti(db, app, null, { limit: 3 });
  const ms = Date.now() - t0;
  // strict, card by card: truth.json lists the cards in reading order (rows top to bottom, left to right), and so
  // does the matcher; the two sequences are aligned (a missed or extra card shifts the rest) and a guess counts
  // only against the card at its own place, never against a duplicate elsewhere on the page
  const T = want.map(norm), P = cards.map((c) => norm(c.candidates[0]!.name));
  const dp = Array.from({ length: P.length + 1 }, () => new Array<number>(T.length + 1).fill(0));
  for (let i = 1; i <= P.length; i++) for (let j = 1; j <= T.length; j++) {
    dp[i]![j] = Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!, dp[i - 1]![j - 1]! + (P[i - 1] === T[j - 1] ? 1 : 0));
  }
  // walk back preferring diagonal steps, so every guess is paired with the card at its place
  const pair = new Array<number>(P.length).fill(-1);
  for (let i = P.length, j = T.length; i > 0 && j > 0;) {
    const diag = dp[i - 1]![j - 1]! + (P[i - 1] === T[j - 1] ? 1 : 0);
    if (dp[i]![j] === diag) { pair[i - 1] = j - 1; i--; j--; }
    else if (dp[i]![j] === dp[i - 1]![j]) i--; else j--;
  }
  let hit = 0;
  const got = cards.map((c, idx) => {
    const top = c.candidates[0]!;
    const want1 = pair[idx]! >= 0 ? want[pair[idx]!]! : null;
    const ok = !!want1 && norm(want1) === P[idx];
    const japanese = pair[idx]! >= 0 && (jp[f] ?? []).includes(pair[idx]!);
    if (japanese) { jpAll++; jpRight += +ok; }
    else if (ok) hit++;
    const in3 = !ok && !!want1 && c.candidates.slice(1).some((x) => norm(x.name) === norm(want1));
    const ex = pair[idx]! >= 0 ? exactOf[f]?.[pair[idx]!] : null;
    const isExact = (x: { set: { code: string }; number: string }) => !!ex && x.set.code === ex[0] && x.number === ex[1];
    if (ex && !japanese) { exact1 += +(ok && isExact(top)); exact3 += +c.candidates.slice(0, 3).some((x) => norm(x.name) === norm(want1!) && isExact(x)); }
    if (japanese && (ok || c.candidates.slice(1).some((x) => norm(x.name) === norm(want1!)))) jpTop3++;
    return { japanese, name: `${top.name} – ${top.set.name} ${top.number}`, want: want1, sim: c.similarity, ok, in3, sure: c.confident, lead: c.candidates[1] ? top.score - c.candidates[1].score : 1, alt: c.candidates.slice(1, 3).map((x) => `${x.name} – ${x.set.name} ${x.number}`) };
  });
  const left = want.filter((_, j) => !pair.includes(j));
  right += hit; all += want.length - (jp[f]?.length ?? 0); exactAll += (exactOf[f] ?? []).filter((e, j) => e && !(jp[f] ?? []).includes(j)).length; wrong += got.filter((g) => !g.ok && !g.japanese).length;
  rows.push({ f, want, got, missed: left, ms });
  console.log(`${f}: cards ${want.length}, found ${cards.length}, right ${hit}, wrong ${got.filter((g) => !g.ok).length}, ${ms} ms`);
  if (process.env.V) for (const g of got) console.log(`   ${g.ok ? 'OK ' : g.in3 ? '#23' : 'NO '} ${(g.sim ?? 0).toFixed(3)} lead ${g.lead.toFixed(3)} ${g.sure ? 'SURE' : ''} ${g.name}   (helyes: ${g.want ?? '-'})`);
  if (OUT) {
    const small = await sharp(app).resize({ width: 640, height: 640, fit: 'inside' }).greyscale().blur(1).raw().toBuffer({ resolveWithObject: true });
    const dets = detectAllCards({ w: small.info.width, h: small.info.height, data: small.data });
    const svg = `<svg width="${small.info.width}" height="${small.info.height}">${dets.map((d) => `<polygon points="${d.quad.map((p) => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="${d.inferred ? 'cyan' : 'lime'}" stroke-width="3"/>`).join('')}</svg>`;
    await sharp(app).resize({ width: 640, height: 640, fit: 'inside' }).composite([{ input: Buffer.from(svg) }]).jpeg().toFile(`${OUT}/det-${f}`);
  }
}
const gs = rows.flatMap((r) => r.got);
console.log(`top3 ${gs.filter((g: any) => !g.japanese && (g.ok || g.in3)).length}`);
if (jpAll) console.log(`Japanese cards (apart): ${jpRight}/${jpAll} right, ${jpTop3}/${jpAll} in the top 3`); console.log(`sure ${gs.filter((g: any) => g.sure).length}, sure but wrong ${gs.filter((g: any) => g.sure && !g.ok).length}`);
console.log(`TOTAL right ${right}/${all} (${Math.round((100 * right) / all)}%), wrong guesses ${wrong}`);
if (exactAll) console.log(`EXACT printing: first ${exact1}/${exactAll} (${Math.round((100 * exact1) / exactAll)}%), top3 ${exact3}/${exactAll}`);
if (OUT) writeFileSync(`${OUT}/binder-results.json`, JSON.stringify(rows, null, 1));
await pool.end();
