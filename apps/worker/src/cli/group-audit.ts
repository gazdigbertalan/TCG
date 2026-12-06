/**
 * Grouping audit: for cards that are easy to mix up (reprints, editions, special printings, slab labels), fetch
 * live eBay listings and write every listing with the group it was rated in, plus the listings the search
 * found that went to another card or to none. Suspicious lines are flagged. Writes group-audit-report.md
 * (public listing data only: titles, prices; no seller names).
 *
 *   pnpm --filter @tcg/worker group-audit          # the trap cards + the 8 most valuable others
 *
 * Costs one eBay call per card per marketplace (about 20 cards × 3 sites).
 */
import { median, printingGroup, slabGroup } from '@tcg/core';
import { createDb, sql } from '@tcg/db';
import { callsLast24h, getCardListings, getLatestRates, listingsConfigFromEnv, refreshCardListings, type ListingView } from '@tcg/services';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env, log } from '../env.js';

const OUT = fileURLToPath(new URL('../../../../group-audit-report.md', import.meta.url));

// [TCGdex set id, card number]: cards with reprints, editions or special printings that sell far apart
const TRAPS: [string, string][] = [
  ['base1', '4'], ['base1', '2'], ['base1', '15'], // Charizard, Blastoise, Venusaur: 1st Ed / Shadowless / 4th print / Celebrations reprint
  ['cel25cc', 'CC002'], // Celebrations Classic Collection Charizard
  ['base4', '4'], // Base Set 2 Charizard
  ['xy12', '11'], // Evolutions Charizard (Base Set look-alike)
  ['sv08.5', '74'], ['sv08.5', '75'], // Prismatic Evolutions Eevee: Poké Ball / Master Ball patterns
  ['sv03.5', '199'], ['sv03.5', '25'], // 151 Charizard ex SIR; Pikachu (stamped promos)
  ['swsh7', '215'], // Umbreon VMAX alt art (Moonbreon)
  ['neo1', '9'], // Lugia Neo Genesis: 1st Edition
  ['swsh12', '186'], // Lugia V alt art
];
const TOP_OTHERS = 8;
const SUSPICIOUS = /\b(reprint|custom|proxy|replica|orica|fan ?art|gold|metal|jumbo|oversized?|sticker|japanese|japan|jpn|korean|chinese|german|french|italian|spanish|read desc|see desc|not (?:psa|graded|real)|art card|code|empty|sample|e-?reader|world championship|lot|bundle|pick|choose|x ?\d\b|\d ?x\b)\b/i;

const { db, pool } = createDb(env.databaseUrl);
const cfg = listingsConfigFromEnv();
if (cfg.source.id === 'ebay-demo' && !process.env.MEASURE_ALLOW_DEMO) {
  log.error('no eBay keys in .env (EBAY_CLIENT_ID / EBAY_CLIENT_SECRET): nothing to audit');
  process.exit(1);
}

const md = (s: string) => s.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
const eur = (v: number | null | undefined) => (v == null ? '—' : `€${v.toFixed(0)}`);
const price = (v: ListingView) => v.converted?.total ?? v.converted?.price ?? null;
const groupOf = (v: ListingView) => {
  const p = printingGroup(v.title, v.card.name);
  const s = v.gradeKey === 'raw' ? '' : slabGroup(v.title);
  return [v.gradeKey === 'raw' ? 'raw' : v.gradeKey.replace(':', ' '), p, s].filter(Boolean).join(' · ');
};

try {
  const fx = await getLatestRates(db);
  const trapCards = await db.execute<{ id: string; name: string; number: string; set_name: string; official_count: number | null }>(sql`
    select c.id, c.name, c.number, s.name as set_name, s.official_count
    from card c join card_set s on s.id = c.set_id
    where (s.code, c.number_normalized) in (${sql.join(TRAPS.map(([code, n]) => sql`(${code}, ${n.toLowerCase().replace(/^([a-z]*)0*(\d+)/, '$1$2')})`), sql`, `)})`);
  const others = await db.execute<{ id: string; name: string; number: string; set_name: string; official_count: number | null }>(sql`
    with latest as (
      select distinct on (card_id) card_id, value from reference_price
      where grade_key = 'raw' and source = 'cardmarket' and price_type = 'trend' and currency = 'EUR'
      order by card_id, as_of_date desc
    )
    select c.id, c.name, c.number, s.name as set_name, s.official_count
    from latest l join card c on c.id = l.card_id join card_set s on s.id = c.set_id
    where c.id not in (${sql.join([...trapCards.rows.map((r) => sql`${r.id}`), sql`'00000000-0000-0000-0000-000000000000'`], sql`, `)})
    order by l.value desc limit ${TOP_OTHERS}`);
  const cards = [...trapCards.rows, ...others.rows];
  log.info({ cards: cards.length, marketplaces: cfg.marketplaces }, 'group audit: start');

  const out: string[] = [
    `# Grouping audit — ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    '',
    `${cards.length} cards (${trapCards.rows.length} easy to mix up, ${others.rows.length} most valuable), marketplaces: ${cfg.marketplaces.join(', ')}. Prices: item + shipping in EUR.`,
    'Flags: ⚠ price far from its group\'s median (under ½ or over 2×), 🔎 title word worth a look, # no card number in the title.',
    '',
  ];
  let flagged = 0;
  for (const [i, c] of cards.entries()) {
    const label = `${c.name} ${c.official_count ? `${c.number}/${c.official_count}` : c.number} (${c.set_name})`;
    const started = new Date();
    out.push(`## ${label}`, '');
    try {
      const fetched = (await refreshCardListings(db, cfg, c.id, { force: true })) ?? [];
      out.push(`eBay: ${fetched.map((r) => `${r.marketplace} ${r.fetched} read of ${r.available ?? '?'}${r.error ? ` (error: ${r.error.slice(0, 60)})` : ''}`).join(', ')}.`, '');
      const views = (await getCardListings(db, c.id, { displayCurrency: 'EUR', rates: fx.rates, deliveryCountry: cfg.deliveryCountry, landed: cfg.landed, limit: 1000 }))
        .filter((v) => v.listingType !== 'auction');
      const groups = new Map<string, ListingView[]>();
      for (const v of views) groups.set(groupOf(v), [...(groups.get(groupOf(v)) ?? []), v]);
      const order = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
      out.push(`Buy-now listings on this card: ${views.length}, in ${groups.size} groups.`, '');
      for (const [g, list] of order) {
        const prices = list.map(price).filter((x): x is number => x != null);
        const med = median(prices);
        out.push(`**${g}** — ${list.length} listing(s), median ${eur(med)}${list.length < 4 ? ' (too few for a median ask)' : ''}`, '');
        for (const v of list.slice(0, 30)) {
          const p = price(v);
          const flags = [
            med != null && p != null && list.length >= 3 && (p < med / 2 || p > med * 2) ? '⚠' : '',
            SUSPICIOUS.test(v.title) ? '🔎' : '',
            // Classic Collection and lettered cards are not written with their own number
            /classic collection/i.test(c.set_name) || /^[a-z]$/i.test(c.number) || new RegExp(`(^|[^0-9])0*${c.number.replace(/^0+/, '')}([^0-9]|$)`).test(v.title) ? '' : '#',
          ].filter(Boolean).join('');
          if (flags) flagged++;
          out.push(`- ${eur(p)} ${flags} ${md(v.title).slice(0, 110)}${v.deal ? ` → ${v.deal.diffPct > 0 ? '+' : ''}${v.deal.diffPct}%` : ''}`);
        }
        if (list.length > 30) out.push(`- … ${list.length - 30} more`);
        out.push('');
      }
      // what this search found that went elsewhere: another card, or no card at all
      const elsewhere = await db.execute<{ title: string; card: string | null; set_name: string | null; number: string | null; exclusion: string | null; language: string | null }>(sql`
        select l.title, oc.name as card, os.name as set_name, oc.number, l.exclusion, l.language
        from listing l left join card oc on oc.id = l.card_id left join card_set os on os.id = oc.set_id
        where l.demo = false and l.last_seen_at >= ${started} and (l.card_id is distinct from ${c.id})
        order by l.card_id nulls first, l.title limit 40`);
      if (elsewhere.rows.length) {
        out.push('Found by this search but not put on this card:', '');
        for (const r of elsewhere.rows) {
          const where = r.card ? `→ ${r.card} ${r.number} (${r.set_name})` : r.exclusion ? `→ left out: ${r.exclusion}` : r.language && r.language !== 'en' ? `→ left out: ${r.language}` : '→ no card';
          out.push(`- ${md(r.title).slice(0, 100)} ${where}`);
        }
        out.push('');
      }
    } catch (e) {
      out.push(`Error: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}`, '');
    }
    log.info({ n: `${i + 1}/${cards.length}`, card: label }, 'group audit: card');
  }
  out.splice(4, 0, `Flagged lines: ${flagged}. eBay calls in the last 24 hours (everything): ${await callsLast24h(db, 'ebay')} of ${cfg.dailyCallLimit} allowed (eBay: 5 000).`);
  writeFileSync(OUT, out.join('\n'));
  log.info({ file: OUT }, 'group audit: done');
} finally {
  await pool.end();
}
