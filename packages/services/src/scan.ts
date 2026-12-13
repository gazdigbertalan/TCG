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
  /** the HP read off the card is this card's */
  hpMatch?: boolean;
  /** how many of this card's ability / attack names were read off the card */
  moveHits?: number;
  /** an attack read off the card that only cards of this name have */
  ownMove?: boolean;
  /** attack names read off the card exactly (not just closely) */
  exactMoves?: number;
}

/** HP and ability / attack names as evidence (measured: 28 photos 23 -> 24, nothing worse, no wrong sure) */
const TEXT_EXTRA = process.env.TEXT_EXTRA !== '0';
/** how closely a read line must hold an ability / attack name (pg_trgm word similarity) */
const MOVE_SIM = Number(process.env.MOVE_SIM ?? 0.6);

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
  // ability and attack names read off the card ("Wide Blast", "Dragon Impact"): they name the card even when its own
  // stylised name was not read; compared letters and digits only
  const flat = (v: string) => v.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ' ').trim();
  const lines = [...new Set((TEXT_EXTRA ? t.lines ?? [] : []).map(flat).filter((l) => l.length >= 5 && l.length <= 40))].slice(0, 40);
  const linesSql = lines.length ? sql`array[${sql.join(lines.map((l) => sql`${l}`), sql`, `)}]::text[]` : null;
  const moveFlat = sql`trim(regexp_replace(lower(m), '[^a-z0-9]+', ' ', 'g'))`;
  // the catalog's ability / attack names the read lines hold, OCR noise and all: "sability initialization" holds
  // Initialization, "volt gyclone" is Volt Cyclone (word similarity; 6+ letters, so short words do not match by chance)
  const moveRows = linesSql
    ? (await db.execute<{ m: string; names: number; exact: boolean }>(sql`
        with mv as (select ${moveFlat} as m, count(distinct card.name)::int as names from card, unnest(card.moves) m group by 1)
        select m, names, exists (select 1 from unnest(${linesSql}) l where (' ' || l || ' ') like ('% ' || m || ' %')) as exact
        from mv where length(m) >= 6 and exists (select 1 from unnest(${linesSql}) l where word_similarity(m, l) >= ${MOVE_SIM})`)).rows
    : [];
  const moves = moveRows.map((x) => String(x.m));
  // read exactly (letters and digits, whole words): only these may decide on their own, so a misread, similar
  // attack name cannot hit a one-of-a-kind attack by chance
  const exactMoves = moveRows.filter((x) => x.exact === true).map((x) => String(x.m));
  const exactSql = exactMoves.length ? sql`array[${sql.join(exactMoves.map((m) => sql`${m}`), sql`, `)}]::text[]` : null;
  // an attack only one card name has ("Sky Return" is not: Shaymin, Shaymin EX, Emolga), long enough not to be read by chance
  const ownMoves = moveRows.filter((x) => x.exact === true && Number(x.names) === 1 && String(x.m).length >= 8).map((x) => String(x.m));
  const ownSql = ownMoves.length ? sql`array[${sql.join(ownMoves.map((m) => sql`${m}`), sql`, `)}]::text[]` : null;
  const movesSql = moves.length ? sql`array[${sql.join(moves.map((m) => sql`${m}`), sql`, `)}]::text[]` : null;
  const moveFilter = movesSql ? sql`exists (select 1 from unnest(c.moves) m where ${moveFlat} = any(${movesSql}))` : sql`false`;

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
             ${t.illustrator ? sql`(similarity(lower(coalesce(c.illustrator, '')), ${t.illustrator}) > 0.5)` : sql`false`} as illus_match,
             ${TEXT_EXTRA && t.hp ? sql`(c.hp = ${t.hp})` : sql`false`} as hp_match,
             ${TEXT_EXTRA && t.hp ? sql`(c.hp is not null and c.hp <> ${t.hp})` : sql`false`} as hp_other,
             ${movesSql ? sql`(select count(*) from unnest(c.moves) m where ${moveFlat} = any(${movesSql}))` : sql`0`}::int as move_hits,
             ${ownSql ? sql`exists (select 1 from unnest(c.moves) m where ${moveFlat} = any(${ownSql}))` : sql`false`} as own_move,
             ${exactSql ? sql`(select count(*) from unnest(c.moves) m where ${moveFlat} = any(${exactSql}))` : sql`0`}::int as exact_moves
      from card c join card_set s on s.id = c.set_id
      where ${numberFilter} or ${nameFilter} or ${moveFilter}
    )
    select sc.*, hint.value as hint_value, hint.currency as hint_currency, hint.source as hint_source,
           (name_score
              -- a number whose set size disagrees with the one read is worth less: one of the two is misread
              + case when number_match then ${t.setTotal ? sql`case when total_match or total_near then 2 else 1 end` : sql`2`} else 0 end + case when total_match then 1 else 0 end
              + case when number_near and name_score >= 0.6 then 1.2 else 0 end + case when total_near then 0.3 else 0 end
              + case when code_match then 1 else 0 end + case when illus_match then 0.8 else 0 end
              -- the printed HP only tells apart cards of the name read (Salamence ex 320 HP, Salamence GX 250 HP), and
              -- only adds: a misread digit ("220" for "320") must not push the right card back or another card forward.
              -- Ability / attack names read off the card find a card whose name was not read.
              + case when hp_match and name_score >= 0.5 then 0.5 else 0 end + least(move_hits, 2) * 0.5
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
    hpMatch: !!x.hp_match,
    moveHits: Number(x.move_hits ?? 0),
    ownMove: x.own_move === true,
    exactMoves: Number(x.exact_moves ?? 0),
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
