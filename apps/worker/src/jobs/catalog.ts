import { normalizeName, normalizeNumber, type CatalogCardDetail } from '@tcg/core';
import { mapLimit, type CatalogSource } from '@tcg/connectors';
import { card, cardSet, game, referencePrice, sql, type Db } from '@tcg/db';
import type { Logger } from 'pino';
import { POKEMONTCG_PICTURES } from './image-fallbacks.js';

const GAME_NAMES: Record<string, string> = { pokemon: 'Pokémon TCG' };
const key = (source: CatalogSource, id: string) => `${source.id}:${id}`;

/**
 * Pictures for cards the catalog source has none for (TCGdex ids). They matter for the image scanner: a card
 * without a picture can only be found by its text.
 */
export const IMAGE_FALLBACKS: Record<string, string> = {
  // Victini, SVP Black Star Promos 208 (Limitless TCG card image)
  'svp-208': 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/SVP/SVP_208_R_EN_LG.png',
  // Mew VMAX, 30th Classic Collection 026: the same artwork as Fusion Strike 114
  '30th-c-026': 'https://assets.tcgdex.net/en/swsh/swsh8/114/high.webp',
  // Greninja BREAK, 30th Classic Collection 009: the same artwork as BREAKpoint 41
  '30th-c-009': 'https://assets.tcgdex.net/en/xy/xy9/41/high.webp',
};

const LIMITLESS = 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci';
/** MEP promos Limitless TCG has no picture for either. */
const MEP_MISSING = new Set(['093']);

/**
 * The picture to use when the catalog source has none: a fixed one above, or, for the Mega Evolution Black Star
 * Promos (TCGdex has no pictures for any of them), the Limitless TCG card image of the same number, or a checked
 * pokemontcg.io picture.
 */
export function imageFallback(sourceId: string): string | null {
  if (IMAGE_FALLBACKS[sourceId]) return IMAGE_FALLBACKS[sourceId]!;
  if (POKEMONTCG_PICTURES[sourceId]) return POKEMONTCG_PICTURES[sourceId]!;
  const mep = /^mep-(\d{3})$/.exec(sourceId);
  if (mep && !MEP_MISSING.has(mep[1]!)) return `${LIMITLESS}/MEP/MEP_${mep[1]}_R_EN_LG.png`;
  return null;
}

export interface SyncSetsResult { sets: number; skippedDigital: number; cards: number; failedSets: string[] }

/**
 * Step 1 (cheap, ~1 request per set): upsert every set and the brief card list
 * (name, number, image). Rarity, variants and prices come later from enrichCards().
 */
export async function syncSets(db: Db, source: CatalogSource, log: Logger, opts: { only?: string[] } = {}): Promise<SyncSetsResult> {
  await db.insert(game).values({ id: source.game, name: GAME_NAMES[source.game] ?? source.game }).onConflictDoNothing();

  let sets = await source.listSets();
  if (opts.only?.length) sets = sets.filter((s) => opts.only!.includes(s.sourceId));
  log.info({ count: sets.length }, 'catalog: syncing sets');

  let cardCount = 0;
  let skipped = 0;
  const failedSets: string[] = [];
  await mapLimit(sets, 4, async (brief) => {
    try {
      const { set, cards } = await source.listSetCards(brief.sourceId);
      if (set.digitalOnly) {
        // e.g. TCG Pocket: nothing to buy, so keep it out of the catalog (and drop it if it got in earlier)
        await db.delete(cardSet).where(sql`${cardSet.catalogKey} = ${key(source, set.sourceId)}`);
        skipped++;
        return;
      }
      const values = {
        gameId: source.game,
        catalogKey: key(source, set.sourceId),
        code: set.sourceId,
        name: set.name,
        series: set.series ?? null,
        ptcgoCode: set.ptcgoCode ?? null,
        officialCount: set.officialCount ?? null,
        totalCount: set.totalCount ?? null,
        releaseDate: set.releaseDate ?? null,
        logoUrl: set.logoUrl ?? null,
        symbolUrl: set.symbolUrl ?? null,
        externalIds: { [source.id]: set.sourceId },
      };
      const [row] = await db.insert(cardSet).values(values)
        .onConflictDoUpdate({ target: cardSet.catalogKey, set: { ...values, updatedAt: sql`now()` } })
        .returning({ id: cardSet.id });

      for (let i = 0; i < cards.length; i += 500) {
        const chunk = cards.slice(i, i + 500).map((c) => ({
          gameId: source.game,
          setId: row!.id,
          catalogKey: key(source, c.sourceId),
          name: c.name,
          nameNormalized: normalizeName(c.name),
          number: c.number,
          numberNormalized: normalizeNumber(c.number),
          imageUrl: c.imageUrl ?? imageFallback(c.sourceId),
          externalIds: { [source.id]: c.sourceId },
        }));
        if (!chunk.length) continue;
        await db.insert(card).values(chunk).onConflictDoUpdate({
          target: card.catalogKey,
          set: {
            setId: sql`excluded.set_id`,
            name: sql`excluded.name`,
            nameNormalized: sql`excluded.name_normalized`,
            number: sql`excluded.number`,
            numberNormalized: sql`excluded.number_normalized`,
            imageUrl: sql`coalesce(excluded.image_url, ${card.imageUrl})`,
            updatedAt: sql`now()`,
          },
        });
      }
      cardCount += cards.length;
    } catch (err) {
      failedSets.push(brief.sourceId);
      log.warn({ set: brief.sourceId, err: String(err) }, 'catalog: set sync failed');
    }
  });

  log.info({ sets: sets.length, skippedDigital: skipped, cards: cardCount, failed: failedSets.length }, 'catalog: sets synced');
  return { sets: sets.length - skipped, skippedDigital: skipped, cards: cardCount, failedSets };
}

export async function saveCardDetail(db: Db, source: CatalogSource, cardId: string, d: CatalogCardDetail) {
  await db.update(card).set({
    rarity: d.rarity ?? null,
    category: d.category ?? null,
    illustrator: d.illustrator ?? null,
    hp: d.hp ?? null,
    moves: d.moves?.length ? d.moves : null,
    types: d.types?.length ? d.types : null,
    variants: d.variants ?? null,
    externalIds: sql`${card.externalIds} || ${JSON.stringify(d.externalIds)}::jsonb`,
    imageUrl: d.imageUrl ?? sql`${card.imageUrl}`,
    enrichedAt: sql`now()`,
    updatedAt: sql`now()`,
  }).where(sql`${card.id} = ${cardId}`);

  // TCGdex sometimes gives two printings the same Cardmarket product (Flareon EX RC6 and the full art RC28 both
  // 288515): its price is then one of them, unknown which, so neither shows a Cardmarket price
  // Cardmarket prices come straight from Cardmarket's price guide (jobs/cardmarket.ts), TCGPlayer's from TCGdex
  let prices = d.prices.filter((p) => p.source !== 'cardmarket');
  const cm = d.externalIds?.cardmarket;
  if (cm != null) {
    // (a card the Cardmarket job told apart keeps the price of its own product: cardmarketFixed)
    const twins = await db.execute<{ id: string; fixed: boolean }>(sql`
      select id, external_ids ? 'cardmarketFixed' as fixed from card
      where external_ids->>'cardmarket' = ${String(cm)} or id = ${cardId}::uuid`);
    if (twins.rows.length > 1) {
      prices = prices.filter((p) => p.source !== 'cardmarket');
      const ids = twins.rows.filter((r) => !r.fixed).map((r) => String(r.id));
      if (ids.length) {
        await db.execute(sql`delete from reference_price where source = 'cardmarket'
          and card_id = any(array[${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}])`);
      }
    }
  }

  // the same for TCGplayer: two printings with one TCGplayer product show neither's TCGplayer price
  const tp = d.externalIds?.tcgplayer;
  if (tp != null) {
    const twins = await db.execute<{ id: string }>(sql`select id from card where external_ids->>'tcgplayer' = ${String(tp)} or id = ${cardId}::uuid`);
    if (twins.rows.length > 1) {
      prices = prices.filter((p) => p.source !== 'tcgplayer');
      await db.execute(sql`delete from reference_price where source = 'tcgplayer'
        and card_id = any(array[${sql.join(twins.rows.map((r) => sql`${String(r.id)}::uuid`), sql`, `)}])`);
    }
  }

  if (prices.length) {
    await db.insert(referencePrice).values(prices.map((p) => ({
      cardId,
      variant: p.variant,
      gradeKey: 'raw',
      source: p.source,
      priceType: p.priceType,
      value: p.value.toFixed(2),
      currency: p.currency,
      asOfDate: p.asOfDate,
    }))).onConflictDoUpdate({
      target: [referencePrice.cardId, referencePrice.variant, referencePrice.gradeKey, referencePrice.source, referencePrice.priceType, referencePrice.asOfDate],
      set: { value: sql`excluded.value`, currency: sql`excluded.currency` },
    });
  }
}

/**
 * Step 2 (1 request per card): fetch rarity, variants and raw reference prices.
 * Never-enriched cards first, newest sets first; then the stalest ones (prices refresh daily).
 */
/** when the card detail first held all it saves now (HP and attack names, then types) */
const DETAIL_SINCE = process.env.DETAIL_SINCE ?? '2026-12-13T11:15:00Z';

export async function enrichCards(db: Db, source: CatalogSource, log: Logger, opts: { limit: number; staleAfterHours?: number; concurrency?: number }) {
  const stale = opts.staleAfterHours ?? 24;
  const prefix = `${source.id}:`;
  const rows = await db.execute<{ id: string; catalog_key: string }>(sql`
    select c.id, c.catalog_key
    from card c join card_set s on s.id = c.set_id
    where c.catalog_key like ${prefix + '%'}
      and (c.enriched_at is null or c.enriched_at < now() - make_interval(hours => ${stale})
           -- fetched before the detail held everything now saved (HP, attack names, types): fetched again, not
           -- only once it is a day old
           or c.enriched_at < ${DETAIL_SINCE}::timestamptz)
    order by c.enriched_at asc nulls first, s.release_date desc nulls last
    limit ${opts.limit}
  `);

  let ok = 0, missing = 0, failed = 0;
  await mapLimit(rows.rows, opts.concurrency ?? 4, async (r) => {
    try {
      const d = await source.getCard(r.catalog_key.slice(prefix.length));
      if (!d) {
        missing++;
        await db.update(card).set({ enrichedAt: sql`now()` }).where(sql`${card.id} = ${r.id}`);
        return;
      }
      await saveCardDetail(db, source, r.id, d);
      ok++;
    } catch (err) {
      failed++;
      log.warn({ card: r.catalog_key, err: String(err) }, 'catalog: enrich failed');
    }
  });
  log.info({ requested: rows.rows.length, ok, missing, failed }, 'catalog: enrichment batch done');
  return { requested: rows.rows.length, ok, missing, failed };
}
