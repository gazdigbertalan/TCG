// run from apps/worker/src like the other tests; the puzzle-piece cards themselves (V-UNION, LEGEND): do they stay recognisable with the penalty?
// each catalog picture becomes a small binder-sized cut-out: plain, hazy (sleeve glare), dark
import sharp from 'sharp';
import { createDb, sql } from '@tcg/db';
import { matchBoth } from '@tcg/services';
const { db, pool } = createDb(process.env.DATABASE_URL!);
const cards = (await db.execute<any>(sql`select id, name, image_url from card where image_url is not null and (name ilike '%V-UNION%' or name ilike '%LEGEND%') order by name`)).rows;
const res: Record<string, [number, number]> = { plain: [0, 0], hazy: [0, 0], dark: [0, 0], heavy: [0, 0] };
for (const c of cards) {
  let r = await fetch(c.image_url.replace(/\/high\.webp$/, '/low.webp'));
  if (!r.ok) r = await fetch(c.image_url);
  if (!r.ok) continue;
  const src = await sharp(Buffer.from(await r.arrayBuffer())).resize(210, 293, { fit: 'fill' }).removeAlpha().toBuffer();
  const variants: Record<string, Buffer> = {
    plain: await sharp(src).blur(0.6).jpeg({ quality: 75 }).toBuffer(),
    hazy: await sharp(src).linear(0.7, 70).blur(0.8).jpeg({ quality: 70 }).toBuffer(),
    dark: await sharp(src).modulate({ brightness: 0.6, saturation: 0.8 }).blur(1).jpeg({ quality: 70 }).toBuffer(),
    heavy: await sharp(src).linear(0.5, 110).blur(1.6).jpeg({ quality: 60 }).toBuffer(),
  };
  for (const [k, img] of Object.entries(variants)) {
    const crop = await sharp(img).resize(252, 352, { fit: 'fill' }).png().toBuffer();
    const m = await matchBoth(db, img, [crop], 3);
    // right: this card, or one with the same name (the same piece printed again)
    const ok = m.candidates[0]?.id === c.id || m.candidates[0]?.name === c.name;
    res[k]![0] += +ok; res[k]![1]++;
  }
}
console.log(Object.entries(res).map(([k, [a, n]]) => `${k} ${a}/${n}`).join('  '));
await pool.end();
