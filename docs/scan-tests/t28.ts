import { createDb } from '@tcg/db';
import { matchImage } from '@tcg/services';
import { parseScanText } from '@tcg/core';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const S = new URL('../../../docs/scan-tests', import.meta.url).pathname;
const D = `${S}/photos28`;
const { db, pool } = createDb(process.env.DATABASE_URL!);
const exp: Record<string, [string, string]> = {
  '01': ['lugia', '149'], '02': ['charizard', '4'], '03': ['magikarp', '203'], '04': ['gengar ex', '154'], '05': ['pikachu ex', '150'],
  '06': ['mewtwo ex', '151'], '07': ['sylveon ex', '153'], '08': ['mew ex', '158'], '09': ['jirachi ex', '155'], '10': ['mewtwo ex', '157'],
  '11': ['rayquaza ex', '85'], '12': ['mew vmax', '114'], '13': ['greninja ex', '148'], '14': ['pikachu', '58'], '15': ['n', '101'],
  '16': ['scizor ex', '108'], '17': ['mega gardevoir ex', '106'], '18': ['palkia', '106'], '19': ['mega charizard x ex', '125'],
  '20': ['mega darkrai ex', '116'], '21': ['mega gengar ex', '35'], '22': ['mewtwo v', 'swsh229'], '23': ['mega rayquaza ex', '138'],
  '24': ['alakazam', '1'], '25': ['lugia', '149'], '26': ['victini', '208'], '27': ['mew vmax', '163'], '28': ['mega greninja ex', '122'],
};
const norm = (n: string) => n.toLowerCase().replace(/-/g, ' ').replace(/^m /, 'mega ').replace(/\blv\.x\b/, '').replace(/\s+/g, ' ').trim();
const numn = (n: string) => n.toLowerCase().replace(/^(svp|swsh)?0*/, (m) => m.replace(/0+$/, '')).replace(/^0+/, '');
// the set size in the file name ("02-charizard-base-4-102") must fit too: Base Set 2 Charizard is 4/130, not 4/102
const total = (f: string) => { const m = f.match(/-\d+-(\d{2,3})(?:-|\.jpg)/); return m ? Number(m[1]) : null; };
const ok = (c: any, e: [string, string], f = '') => norm(c.name) === e[0] && (c.set.name === '30th Classic Collection' ||
  ((numn(c.number) === numn(e[1]) || c.number.toLowerCase() === e[1]) && (!total(f) || !c.set.officialCount || c.set.officialCount === total(f))));
const rows: any[] = [];
for (const f of readdirSync(D).filter((x) => x.endsWith('.jpg')).sort()) {
  const id = f.slice(0, 2), e = exp[id]!;
  const lines = readFileSync(`${S}/ocr28/${f.replace('.jpg', '.txt')}`, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l.length >= 2);
  const parsed = parseScanText(lines);
  const img = readFileSync(`${D}/${f}`);
  const io = await matchImage(db, img, null, { limit: 3, framed: false });
  const m = await matchImage(db, img, parsed, { limit: 3, framed: false });
  const rank = m.candidates.findIndex((c: any) => ok(c, e, f)) + 1;
  const irank = io.candidates.findIndex((c: any) => ok(c, e, f)) + 1;
  const basis = !m.candidates[0] ? '-' : io.candidates[0]?.id === m.candidates[0].id ? (parsed.names.length || parsed.number ? 'kép (a szöveg megerősítette vagy nem változtatott)' : 'kép (szöveg nem volt)') : 'szöveg (felülírta a képet)';
  rows.push({ f, read: [parsed.names.join(', '), parsed.number ? `${parsed.number}${parsed.setTotal ? '/' + parsed.setTotal : ''}` : ''].filter(Boolean).join(' · ') || '(semmi)', rank, irank, confident: m.confident, sim: m.similarity, basis,
    cands: m.candidates.map((c: any) => `${c.name} – ${c.set.name} ${c.number}`), icands: io.candidates.map((c: any) => `${c.name} – ${c.set.name} ${c.number}`) });
  console.log(rank === 1 ? 'OK ' : rank ? `#${rank}` : 'NO ', irank === 1 ? 'img1' : `img${irank}`, f, '|', rows.at(-1).read, '|', rows.at(-1).cands.join(' / '));
}
writeFileSync(`${S}/t28-results.json`, JSON.stringify(rows, null, 1));
await pool.end();
