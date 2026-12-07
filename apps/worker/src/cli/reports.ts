/**
 * "Not this card" reports from the app, as a Markdown file to paste into the chat: what the listing was shown as,
 * what the users said, and what today's rules make of the title (so fixed ones show as fixed).
 *
 *   pnpm --filter @tcg/worker reports [days]
 */
import { classifyListing, isUnknownGrade, matchListing, parseGrading, printingGroup } from '@tcg/core';
import { createDb, sql } from '@tcg/db';
import { loadCandidates, loadSetNames, MATCH_THRESHOLD } from '@tcg/services';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from '../env.js';

const OUT = fileURLToPath(new URL('../../../../jelzesek.md', import.meta.url));
const days = Math.max(1, Math.min(365, Number(process.argv[2]) || 30));
const REASON: Record<string, string> = { wrong_card: 'wrong card', wrong_printing: 'wrong printing', wrong_grade: 'wrong grade' };

const { db, pool } = createDb(env.databaseUrl);
try {
  const r = await db.execute<{ title: string; card_name: string | null; number: string | null; set_name: string | null; grade_key: string; printing: string; reasons: string[]; users: number }>(sql`
    select m.title, c.name as card_name, c.number, s.name as set_name, m.grade_key, m.printing,
      array_agg(distinct m.reason) as reasons, count(distinct m.user_id)::int as users
    from match_report m left join card c on c.id = m.card_id left join card_set s on s.id = c.set_id
    where m.created_at > now() - make_interval(days => ${days})
    group by m.title, c.name, c.number, s.name, m.grade_key, m.printing
    order by users desc, max(m.created_at) desc
    limit 300`);
  const setNames = await loadSetNames(db);
  const out = [`# "Not this card" reports — last ${days} days`, '', `Reports: ${r.rows.length}.`, ''];
  for (const row of r.rows) {
    const shown = row.card_name ? `${row.card_name} ${row.number} (${row.set_name})` : '(card removed)';
    let now = '';
    if (row.card_name) {
      const cls = classifyListing(row.title);
      const m = matchListing(row.title, await loadCandidates(db, row.card_name), { setNames });
      const g = parseGrading(row.title);
      const card = cls.isSingle && cls.language === 'en' && m.confidence >= MATCH_THRESHOLD ? `${m.candidate!.name} ${m.candidate!.numberNormalized} (${m.candidate!.setName})` : `left out: ${cls.exclusion ?? (cls.language !== 'en' ? cls.language : 'no card')}`;
      now = ` → now: ${card} · ${isUnknownGrade(g) ? 'unknown' : g.gradeKey}${printingGroup(row.title, row.card_name) ? ` · ${printingGroup(row.title, row.card_name)}` : ''}`;
    }
    out.push(`- ${row.title.replace(/\s+/g, ' ').slice(0, 120)}`,
      `  shown: ${shown} · ${row.grade_key}${row.printing ? ` · ${row.printing}` : ''} — said: ${row.reasons.map((x) => REASON[x] ?? x).join(', ')} (${row.users} user${row.users > 1 ? 's' : ''})${now}`);
  }
  writeFileSync(OUT, out.join('\n') + '\n');
  console.log(`${r.rows.length} reports → ${OUT}`);
} finally {
  await pool.end();
}
