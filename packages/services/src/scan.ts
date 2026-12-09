import type { ScanText } from '@tcg/core';
import { sql, type Db } from '@tcg/db';

export interface ScanCandidate {
  id: string;
  name: string;
  number: string;
  rarity: string | null;
  imageUrl: string | null;
  set: { id: string; name: string; code: string; officialCount: number | null; releaseDate: string | null; series: string | null };
  priceHint: { value: number; currency: string; source: string } | null;
  /** higher is better: name similarity (0–1) + 2 for the number + 1 each for the set size and set code */
  score: number;
  numberMatch: boolean;
  /** the set size read off the card is this card's set size */
  totalMatch?: boolean;
  /** how much the read name looks like this card's (0–1) */
  nameScore?: number;
}

export interface ScanMatch {
  candidates: ScanCandidate[];
  /** the top candidate is safe to open without asking */
  confident: boolean;
}

/**
 * Catalog cards that fit what the camera read: the collector number narrows it down, the name decides
 * between sets, the set size and printed set code break ties. Up to `limit` candidates, best first.
 */
export async function matchScan(db: Db, t: ScanText, limit = 3): Promise<ScanMatch> {
  const names = t.names.slice(0, 6);
  if (!names.length && !t.number) return { candidates: [], confident: false };
  const nameScore = names.length
    // whole-name similarity, or (a little lower) the read words found inside a longer name: "charizard x" in "mega charizard x ex"
    ? sql`greatest(${sql.join(names.map((n) => sql`similarity(c.name_normalized, ${n}), 0.9 * word_similarity(${n}, c.name_normalized)`), sql`, `)})`
    : sql`0`;
  const nameFilter = names.length
    ? sql`(${sql.join(names.map((n) => sql`(c.name_normalized % ${n} or ${n} <% c.name_normalized)`), sql` or `)})`
    : sql`false`;
  // a small digit lost at the front ("125" read as "25") is the most common misread on the tiny number
  const near = t.number && /^\d{1,3}$/.test(t.number) ? `_${t.number}` : null;
  const numberFilter = t.number ? sql`c.number_normalized = ${t.number}` : sql`false`;

  const r = await db.execute<Record<string, unknown>>(sql`
    with scored as (
      select c.id, c.name, c.number, c.rarity, c.image_url,
             s.id as set_id, s.name as set_name, s.code as set_code, s.official_count, s.release_date, s.series,
             ${nameScore}::float as name_score,
             ${t.number ? sql`(c.number_normalized = ${t.number})` : sql`false`} as number_match,
             ${near ? sql`(c.number_normalized like ${near})` : sql`false`} as number_near,
             ${t.setTotal ? sql`(s.official_count = ${t.setTotal})` : sql`false`} as total_match,
             ${t.setTotal ? sql`(s.official_count <> ${t.setTotal} and s.official_count::text like ${`${t.setTotal}%`})` : sql`false`} as total_near,
             ${t.setCode ? sql`(upper(s.ptcgo_code) = ${t.setCode})` : sql`false`} as code_match,
             ${t.illustrator ? sql`(similarity(lower(coalesce(c.illustrator, '')), ${t.illustrator}) > 0.5)` : sql`false`} as illus_match
      from card c join card_set s on s.id = c.set_id
      where ${numberFilter} or ${nameFilter}
    )
    select sc.*, hint.value as hint_value, hint.currency as hint_currency, hint.source as hint_source,
           (name_score
              -- a number whose set size disagrees with the one read is worth less: one of the two is misread
              + case when number_match then ${t.setTotal ? sql`case when total_match or total_near then 2 else 1 end` : sql`2`} else 0 end + case when total_match then 1 else 0 end
              + case when number_near and name_score >= 0.6 then 1.2 else 0 end + case when total_near then 0.3 else 0 end
              + case when code_match then 1 else 0 end + case when illus_match then 0.8 else 0 end
              -- a name read clearly is worth more than a small number that is easy to misread
              + case when name_score >= 0.8 then 1.5 else 0 end) as score
    from scored sc
    left join lateral (
      select rp.value, rp.currency, rp.source from reference_price rp
      where rp.card_id = sc.id and rp.grade_key = 'raw' and rp.source = 'cardmarket' and rp.price_type = 'trend'
      order by rp.as_of_date desc, (rp.variant = 'normal' or rp.variant = 'holo') desc limit 1
    ) hint on true
    -- a number match with a name that looks nothing like it is another card with the same number: a matching set
    -- size alone does not save it (a misread "125/094" → "25/90" found Weavile for a Mega Charizard X ex)
    where not (number_match and ${names.length > 0} and name_score < 0.15 and not code_match)
    order by score desc, release_date desc nulls last
    limit ${limit}`);

  const candidates: ScanCandidate[] = r.rows.map((x) => ({
    id: x.id as string,
    name: x.name as string,
    number: x.number as string,
    rarity: (x.rarity as string) ?? null,
    imageUrl: (x.image_url as string) ?? null,
    set: {
      id: x.set_id as string, name: x.set_name as string, code: x.set_code as string,
      officialCount: (x.official_count as number) ?? null,
      releaseDate: x.release_date ? String(x.release_date).slice(0, 10) : null, series: (x.series as string) ?? null,
    },
    priceHint: x.hint_value != null ? { value: Number(x.hint_value), currency: String(x.hint_currency).trim(), source: x.hint_source as string } : null,
    score: Math.round(Number(x.score) * 100) / 100,
    numberMatch: !!x.number_match,
    totalMatch: !!x.total_match,
    nameScore: Number(x.name_score),
  }));
  const [a, b] = candidates;
  // confident: number + (name or set) agree, and the runner-up is clearly behind; when a name was read it must
  // look like the card's (else the number was probably misread: show the choices instead of jumping)
  const nameAgrees = !a || !names.length || (a.nameScore ?? 0) >= 0.3;
  // a set size was read and it is another set's: the number may be a misread too ("125/094" → "25/90")
  const totalAgrees = !a || !t.setTotal || !!a.totalMatch;
  const confident = !!a && a.numberMatch && nameAgrees && totalAgrees && a.score >= 2.6 && (!b || a.score - b.score >= 0.5);
  return { candidates, confident };
}
