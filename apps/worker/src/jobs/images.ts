import { sql, type Db } from '@tcg/db';
import type { Logger } from 'pino';

/**
 * Cards TCGdex has no picture for (Trainer Gallery, Shiny Vault, Galarian Gallery, promos …): try the same card
 * on pokemontcg.io's free image host and keep the first picture that exists. Set codes differ a little:
 * TCGdex "sm7.5" / "swsh12.5gg" is pokemontcg.io "sm75" / "swsh12pt5gg".
 */
export async function fillMissingImages(db: Db, log: Logger, opts: { limit?: number; concurrency?: number } = {}) {
  const rows = await db.execute<{ id: string; number: string; code: string }>(sql`
    select c.id, c.number, s.code from card c join card_set s on s.id = c.set_id
    where c.image_url is null and s.code is not null
    -- random: cards no host has a picture for must not block the rest run after run
    order by random() limit ${opts.limit ?? 400}`);
  let found = 0;
  const queue = [...rows.rows];
  const worker = async () => {
    for (let r = queue.shift(); r; r = queue.shift()) {
      for (const url of candidates(r.code, r.number)) {
        if (await exists(url)) {
          await db.execute(sql`update card set image_url = ${url} where id = ${r.id} and image_url is null`);
          found++;
          break;
        }
      }
    }
  };
  await Promise.all(Array.from({ length: opts.concurrency ?? 8 }, worker));
  // still none (a set too new for either host, e.g. a Classic Collection reprint): the same card by the same
  // illustrator elsewhere is the same artwork, so its picture stands in
  const reused = (await db.execute(sql`
    update card c set image_url = (
      select o.image_url from card o
      where o.name_normalized = c.name_normalized and o.illustrator = c.illustrator and o.image_url is not null and o.id <> c.id
      order by o.id limit 1)
    where c.image_url is null and c.illustrator is not null
      and exists (select 1 from card o where o.name_normalized = c.name_normalized and o.illustrator = c.illustrator
                  and o.image_url is not null and o.id <> c.id)`)).rowCount ?? 0;
  log.info({ tried: rows.rows.length, found, reused }, 'missing card images filled');
  return { tried: rows.rows.length, found, reused };
}

export function candidates(code: string, number: string): string[] {
  const c = code.toLowerCase();
  const sets = [...new Set([c, c.replace('.5', '5'), c.replace('.5', 'pt5')])];
  // "085" → "85"; "SV001" → "SV1" too, the hosts disagree on padding
  const nums = [...new Set([number, number.replace(/^([A-Za-z]*)0+(\d)/, '$1$2')])];
  return sets.flatMap((s) => nums.map((n) => `https://images.pokemontcg.io/${s}/${encodeURIComponent(n)}.png`));
}

async function exists(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(8000) });
    return res.ok && (res.headers.get('content-type') ?? '').startsWith('image/');
  } catch {
    return false;
  }
}
