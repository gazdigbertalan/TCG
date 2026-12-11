// synthetic multi-card pictures: 3x3 binder pages and cards scattered on a table, with the truth (tcgdex ids)
import sharp from 'sharp';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const D = new URL('../../../docs/scan-tests/cards100', import.meta.url).pathname;
const O = process.env.OUT ?? '/tmp/multi';
const rows = readFileSync(`${D}/manifest.csv`, 'utf8').trim().split('\n').slice(1).map((l) => l.split(',')).filter((r) => r[6] === 'ok');
const files = readdirSync(D).filter((x) => x.endsWith('.webp'));
const pool = rows.map((r) => ({ id: r[4]!, f: files.find((x) => x.startsWith(r[0]!.padStart(2, '0') + '-'))! })).filter((x) => x.f);
let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const truth: Record<string, string[]> = {};
let k = 0;
const take = (n: number) => Array.from({ length: n }, () => pool[(k++ * 7) % pool.length]!);
for (let p = 0; p < 8; p++) {
  // binder page: 3x3 pockets, card 300x419, gaps, dark page, light sleeve rim
  const W = 1200, H = 1600, cw = 330, ch = Math.round(cw * 88 / 63), gx = 40, gy = 40;
  const x0 = Math.round((W - 3 * cw - 2 * gx) / 2), y0 = Math.round((H - 3 * ch - 2 * gy) / 2);
  const cards = take(9);
  const comps = [];
  for (let i = 0; i < 9; i++) {
    const x = x0 + (i % 3) * (cw + gx), y = y0 + Math.floor(i / 3) * (ch + gy);
    const rim = await sharp({ create: { width: cw + 16, height: ch + 16, channels: 3, background: { r: 70, g: 72, b: 78 } } }).png().toBuffer();
    comps.push({ input: rim, left: x - 8, top: y - 8 });
    comps.push({ input: await sharp(readFileSync(`${D}/${cards[i]!.f}`)).resize(cw, ch, { fit: 'fill' }).modulate({ brightness: 0.9 + rnd() * 0.15 }).toBuffer(), left: x, top: y });
  }
  const bg = { r: 20 + Math.floor(rnd() * 20), g: 20 + Math.floor(rnd() * 20), b: 25 + Math.floor(rnd() * 20) };
  let img = await sharp({ create: { width: W, height: H, channels: 3, background: bg } }).composite(comps).png().toBuffer();
  // sleeve glare stripe + slight rotation + blur
  const glare = Buffer.from(`<svg width="${W}" height="${H}"><rect x="${rnd() * W * 0.6}" y="0" width="${W * 0.12}" height="${H}" fill="white" fill-opacity="0.18" transform="rotate(${10 + rnd() * 20})"/></svg>`);
  img = await sharp(img).composite([{ input: glare, blend: 'screen' }]).png().toBuffer();
  img = await sharp(img).rotate((rnd() - 0.5) * 6, { background: bg }).blur(0.8).jpeg({ quality: 85 }).toBuffer();
  const name = `binder-${p}.jpg`; writeFileSync(`${O}/${name}`, img); truth[name] = cards.map((c) => c.id);
}
for (let p = 0; p < 8; p++) {
  // 2-4 cards scattered on a table, rotated up to ±12°
  const W = 1200, H = 1600, n = 2 + (p % 3), cards = take(n);
  const bg = { r: 110 + Math.floor(rnd() * 60), g: 80 + Math.floor(rnd() * 40), b: 50 + Math.floor(rnd() * 30) };
  const cw = n === 2 ? 480 : 400, ch = Math.round(cw * 88 / 63);
  const slots = n === 2 ? [[60, 300], [660, 400]] : [[40, 60], [640, 120], [80, 860], [660, 900]];
  const comps = [];
  for (let i = 0; i < n; i++) {
    const card = await sharp(readFileSync(`${D}/${cards[i]!.f}`)).resize(cw, ch, { fit: 'fill' }).rotate((rnd() - 0.5) * 24, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    comps.push({ input: card, left: slots[i]![0]!, top: slots[i]![1]! });
  }
  let img = await sharp({ create: { width: W, height: H, channels: 3, background: bg } }).composite(comps).blur(0.7).modulate({ brightness: 0.9 }).jpeg({ quality: 85 }).toBuffer();
  const name = `table-${p}.jpg`; writeFileSync(`${O}/${name}`, img); truth[name] = cards.map((c) => c.id);
}
writeFileSync(`${O}/truth.json`, JSON.stringify(truth, null, 1));
console.log(Object.keys(truth).length, 'pictures');
