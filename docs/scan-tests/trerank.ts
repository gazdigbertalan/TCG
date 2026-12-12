// run from apps/worker/src like the other tests; simulation of the phone's per-card reading on binder pages (Tesseract here; the phone has ML Kit)
import sharp from 'sharp';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createDb } from '@tcg/db';
import { matchImageMulti, rerankByText } from '@tcg/services';
const norm = (n: string) => n.toLowerCase().replace(/\(.*?\)/g, '').replace(/\blv\.?\s*\d+\b/, '').replace(/[^a-z0-9]+/g, '');
const { db, pool } = createDb(process.env.DATABASE_URL!);
for (const set of (process.env.SETS ?? 'binder8,binder10,binder-set3').split(',')) {
  const S = `/home/user/TCG/docs/scan-tests/${set}`;
  const truth: Record<string, string[]> = JSON.parse(readFileSync(`${S}/truth.json`, 'utf8'));
  let a = 0, b = 0, n = 0, changed = 0, fixed = 0, broke = 0;
  for (const [f, want] of Object.entries(truth)) {
    const orig = await sharp(readFileSync(`${S}/${f}`)).rotate().toBuffer();
    const meta = await sharp(orig).metadata();
    const app = await sharp(await sharp(orig).resize({ width: 1024 }).jpeg({ quality: 90 }).toBuffer()).jpeg({ quality: 80 }).toBuffer();
    const K = Number(process.env.K ?? 10);
    const cards = await matchImageMulti(db, app, null, { limit: K });
    if (cards.length !== want.length) { n += want.length; continue; } // alignment-free comparison only where counts agree
    for (const [k, c] of cards.entries()) {
      const w = norm(want[k]!);
      let top = c.candidates[0]!;
      if (!c.confident) {
        const xs = c.quad.map((p) => p.x * meta.width!), ys = c.quad.map((p) => p.y * meta.height!);
        const pad = 0.03 * (Math.max(...xs) - Math.min(...xs));
        const left = Math.max(0, Math.floor(Math.min(...xs) - pad)), topY = Math.max(0, Math.floor(Math.min(...ys) - pad));
        const width = Math.min(meta.width! - left, Math.ceil(Math.max(...xs) - Math.min(...xs) + 2 * pad));
        const height = Math.min(meta.height! - topY, Math.ceil(Math.max(...ys) - Math.min(...ys) + 2 * pad));
        writeFileSync('/tmp/claude-0/s/470993665810/rr.jpg', await sharp(orig).extract({ left, top: topY, width, height }).jpeg().toBuffer());
        const lines = execFileSync('tesseract', ['/tmp/claude-0/s/470993665810/rr.jpg', '-', '--psm', '11'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').map((l) => l.trim()).filter((l) => l.length >= 2);
        const r = await rerankByText(db, c.candidates.slice(0, K).map((x) => x.id), lines, readFileSync('/tmp/claude-0/s/470993665810/rr.jpg'));
        if (r.changed) { changed++; top = [...(r.added ?? []), ...c.candidates].find((x) => x.id === r.order[0])!; }
      }
      const okA = norm(c.candidates[0]!.name) === w, okB = norm(top.name) === w;
      a += +okA; b += +okB; n++;
      if (!okA && okB) fixed++; if (okA && !okB) broke++;
    }
  }
  console.log(set, `picture ${a}/${n}  +card text ${b}/${n}  re-ranked ${changed} (fixed ${fixed}, broke ${broke})`);
}
await pool.end();
