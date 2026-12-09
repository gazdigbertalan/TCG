import { convert, DISPLAY_CURRENCIES, parseCardQuery, roundMoney } from '@tcg/core';
import { getLatestRates } from '@tcg/services';
import { sql, type Db } from '@tcg/db';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

const SearchQuery = z.object({
  q: z.string().trim().min(1).max(100),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(1000).default(0),
  /** only cards of this set (the set chips above the results) */
  setId: z.uuid().optional(),
  /** price hints in this currency (latest ECB rates) */
  currency: z.enum(DISPLAY_CURRENCIES).optional(),
});

export interface CardSummary {
  id: string;
  name: string;
  number: string;
  rarity: string | null;
  imageUrl: string | null;
  set: { id: string; name: string; code: string; officialCount: number | null; releaseDate: string | null; series: string | null };
  /** Cardmarket trend for the card's main printing, if known (EUR) */
  priceHint: { value: number; currency: string; source: string } | null;
}

export async function cardRoutes(app: FastifyInstance, db: Db) {
  /**
   * Fuzzy card search: "Pikachu", "charizard 4/102", "umbreon vmax tg23".
   * Name similarity (pg_trgm) + exact number / set-size boosts.
   */
  app.get('/cards/search', async (req) => {
    const { q, limit, offset, setId, currency } = SearchQuery.parse(req.query);
    const p = parseCardQuery(q);
    const name = p.name;
    const num = p.number ?? null;
    const total = p.setTotal ?? null;

    const nameFilter = name
      ? sql`(c.name_normalized % ${name} or c.name_normalized like ${'%' + name.replace(/[%_]/g, '') + '%'})`
      : sql`true`;
    // A number with no name must match exactly; with a name it is only a ranking boost.
    const numberFilter = !name && num ? sql`c.number_normalized = ${num}` : sql`true`;

    // equal scores ("Pikachu": every Pikachu) list one card per set first, newest set first, so a set with
    // dozens of the same name (30th Celebration's 30 Pikachus) does not fill the first page
    const rows = await db.execute<Record<string, unknown>>(sql`
      select * from (
      select c.id, c.name, c.number, c.rarity, c.image_url,
             s.id as set_id, s.name as set_name, s.code as set_code, s.official_count, s.release_date, s.series,
             hint.value as hint_value, hint.currency as hint_currency, hint.source as hint_source,
             (
               ${name ? sql`similarity(c.name_normalized, ${name})
                 + case when c.name_normalized = ${name} then 1.0
                        when c.name_normalized like ${name.replace(/[%_]/g, '') + '%'} then 0.5 else 0 end` : sql`0`}
               + ${num ? sql`case when c.number_normalized = ${num} then 2.0 else 0 end` : sql`0`}
               + ${total ? sql`case when s.official_count = ${total} then 1.0 else 0 end` : sql`0`}
             ) as score
      from card c
      join card_set s on s.id = c.set_id
      left join lateral (
        select rp.value, rp.currency, rp.source from reference_price rp
        where rp.card_id = c.id and rp.grade_key = 'raw' and rp.source = 'cardmarket' and rp.price_type = 'trend'
        order by rp.as_of_date desc, (rp.variant = 'normal' or rp.variant = 'holo') desc limit 1
      ) hint on true
      where ${nameFilter} and ${numberFilter} and ${setId ? sql`c.set_id = ${setId}` : sql`true`}
      ) r
      order by score desc, row_number() over (partition by set_id, score order by number) , release_date desc nulls last, number
      limit ${limit} offset ${offset}
    `);

    const items = rows.rows.map(toSummary);
    if (currency) {
      const { rates } = await getLatestRates(db);
      for (const it of items) {
        const h = it.priceHint;
        const x = h ? convert(h.value, h.currency, currency, rates) : null;
        if (h && x != null) it.priceHint = { ...h, value: roundMoney(x, currency), currency };
      }
    }
    return { query: p, items };
  });

  app.get('/cards/:id', async (req, reply) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const { currency } = z.object({ currency: z.enum(DISPLAY_CURRENCIES).optional() }).parse(req.query);
    const rows = await db.execute<Record<string, unknown>>(sql`
      select c.id, c.name, c.number, c.rarity, c.image_url, c.category, c.illustrator, c.variants, c.external_ids,
             s.id as set_id, s.name as set_name, s.code as set_code, s.official_count, s.release_date, s.series,
             null::numeric as hint_value, null as hint_currency, null as hint_source
      from card c join card_set s on s.id = c.set_id where c.id = ${id}
    `);
    const row = rows.rows[0];
    if (!row) return reply.status(404).send({ error: 'not_found' });

    // Latest value per (variant, grade, source, type)
    const prices = await db.execute<Record<string, unknown>>(sql`
      select distinct on (variant, grade_key, source, price_type)
             variant, grade_key, source, price_type, value, currency, as_of_date, sample_size
      from reference_price where card_id = ${id}
      order by variant, grade_key, source, price_type, as_of_date desc
    `);

    const rates = currency ? (await getLatestRates(db)).rates : null;
    const display = (value: number, from: string) => {
      const x = rates && currency ? convert(value, from, currency, rates) : null;
      return x == null ? null : { value: roundMoney(x, currency!), currency: currency! };
    };
    return {
      ...toSummary(row),
      category: row.category ?? null,
      illustrator: row.illustrator ?? null,
      variants: row.variants ?? null,
      externalIds: row.external_ids ?? {},
      referencePrices: prices.rows.map((p) => ({
        variant: p.variant,
        gradeKey: p.grade_key,
        source: p.source,
        priceType: p.price_type,
        value: Number(p.value),
        currency: p.currency,
        asOfDate: p.as_of_date,
        sampleSize: p.sample_size ?? null,
        /** the value in the requested display currency (latest FX), when asked for */
        display: display(Number(p.value), String(p.currency).trim()),
      })),
    };
  });

  /** The sets a search's cards come from, newest first, with how many of its cards each holds: "Pikachu" → 151 (1), … */
  app.get('/cards/search/sets', async (req) => {
    const { q } = SearchQuery.parse(req.query);
    const p = parseCardQuery(q);
    if (!p.name) return { items: [] };
    const name = p.name;
    const rows = await db.execute<{ id: string; name: string; series: string | null; release_date: string | null; n: number }>(sql`
      select s.id, s.name, s.series, s.release_date, count(*)::int as n
      from card c join card_set s on s.id = c.set_id
      where (c.name_normalized % ${name} or c.name_normalized like ${'%' + name.replace(/[%_]/g, '') + '%'})
      group by s.id order by s.release_date desc nulls last limit 200
    `);
    return { items: rows.rows.map((r) => ({ id: r.id, name: r.name, series: r.series, releaseDate: r.release_date, count: r.n })) };
  });

  app.get('/sets', async () => {
    const rows = await db.execute<Record<string, unknown>>(sql`
      select s.id, s.code, s.name, s.series, s.release_date, s.official_count, s.logo_url, count(c.id)::int as card_count
      from card_set s left join card c on c.set_id = s.id
      group by s.id order by s.release_date desc nulls last
    `);
    return { items: rows.rows };
  });
}

function toSummary(r: Record<string, unknown>): CardSummary {
  return {
    id: r.id as string,
    name: r.name as string,
    number: r.number as string,
    rarity: (r.rarity as string) ?? null,
    imageUrl: (r.image_url as string) ?? null,
    set: {
      id: r.set_id as string,
      name: r.set_name as string,
      code: r.set_code as string,
      officialCount: (r.official_count as number) ?? null,
      releaseDate: r.release_date ? String(r.release_date).slice(0, 10) : null,
      series: (r.series as string) ?? null,
    },
    priceHint: r.hint_value != null
      ? { value: Number(r.hint_value), currency: r.hint_currency as string, source: r.hint_source as string }
      : null,
  };
}
