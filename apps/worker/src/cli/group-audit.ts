/**
 * Grouping audit: for cards that are easy to mix up (reprints, editions, special printings, slab labels), fetch
 * live eBay listings and write every listing with the group it was rated in, plus the listings the search
 * found that went to another card or to none. Suspicious lines are flagged. Writes group-audit-report.md
 * (public listing data only: titles, prices; no seller names).
 *
 *   pnpm --filter @tcg/worker group-audit          # the trap cards + the 8 most valuable others
 *
 * Costs about 700 eBay calls: ~20 cards read deeply (up to 6 pages × 3 sites), ~50 more across every era read 2 pages deep.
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
// [TCGdex set id, card number]: one or two cards per era and per kind of special printing, read less deeply
const WIDE: [string, string][] = [
  // WOTC: 1st Edition / Shadowless / red cheeks, Black Star promos, Shining, Legendary Collection reverse, e-card
  ['base1', '58'], ['base1', '8'], ['base1', '1'], ['base2', '60'], ['base3', '5'], ['base5', '4'], ['gym2', '2'],
  ['basep', '1'], ['basep', '8'], ['neo2', '13'], ['neo3', '65'], ['neo4', '107'], ['lc', '3'], ['ecard1', '6'], ['ecard3', '146'],
  // EX, Gold Star, DP/Platinum LV.X, HGSS LEGEND halves
  ['ex6', '105'], ['ex15', '100'], ['dp3', '3'], ['pl3', '143'], ['hgss1', '113'], ['hgss1', '114'],
  // BW, XY (Mega, Radiant Collection), SM (GX, alt art, Shiny Vault, Tag Team)
  ['bw7', '20'], ['xy2', '107'], ['xy2', '69'], ['g1', 'RC29'], ['g1', '11'], ['sm3', '150'], ['sm9', '170'], ['sma', 'SV49'], ['sm115', '9'], ['sm12', '251'],
  // SWSH: VMAX, Shiny Vault, alt arts, Galarian Gallery, Radiant, promos, McDonald's
  ['swsh3.5', '74'], ['swsh4.5sv', 'SV107'], ['swsh7', '218'], ['swsh9', '154'], ['swsh11', '186'], ['swsh12.5gg', 'GG70'], ['swsh10.5', '11'], ['swshp', 'SWSH260'],
  // SV and Mega Evolution: SIR, shiny, gold, trainer SIR, promos, McDonald's, 30th Celebration and its Classic Collection
  ['sv03', '223'], ['sv03.5', '205'], ['sv04.5', '234'], ['sv08', '238'], ['sv08.5', '161'], ['sv02', '269'], ['svp', '056'], ['2024sv', '1'],
  ['30th', '149'], ['30th-c', '001'], ['me01', '178'],
];
const WIDE_PAGES = 2; // result pages per marketplace for the wide cards: enough to see how their titles group
const SHOWN = 12; // lines per group in the report: flagged ones first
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
  const trapCards = await db.execute<{ id: string; name: string; number: string; set_name: string; official_count: number | null; rarity: string | null }>(sql`
    select c.id, c.name, c.number, c.rarity, s.name as set_name, s.official_count
    from card c join card_set s on s.id = c.set_id
    where (s.code, c.number_normalized) in (${sql.join(TRAPS.map(([code, n]) => sql`(${code}, ${n.toLowerCase().replace(/^([a-z]*)0*(\d+)/, '$1$2')})`), sql`, `)})`);
  const wideCards = await db.execute<{ id: string; name: string; number: string; set_name: string; official_count: number | null; rarity: string | null }>(sql`
    select c.id, c.name, c.number, c.rarity, s.name as set_name, s.official_count
    from card c join card_set s on s.id = c.set_id
    where (s.code, lower(c.number)) in (${sql.join(WIDE.map(([code, n]) => sql`(${code}, ${n.toLowerCase()})`), sql`, `)})
    order by s.release_date nulls last, c.number`);
  const others = await db.execute<{ id: string; name: string; number: string; set_name: string; official_count: number | null; rarity: string | null }>(sql`
    with latest as (
      select distinct on (card_id) card_id, value from reference_price
      where grade_key = 'raw' and source = 'cardmarket' and price_type = 'trend' and currency = 'EUR'
      order by card_id, as_of_date desc
    )
    select c.id, c.name, c.number, c.rarity, s.name as set_name, s.official_count
    from latest l join card c on c.id = l.card_id join card_set s on s.id = c.set_id
    where c.id not in (${sql.join([...trapCards.rows, ...wideCards.rows].map((r) => sql`${r.id}`).concat( sql`'00000000-0000-0000-0000-000000000000'`), sql`, `)})
    order by l.value desc limit ${TOP_OTHERS}`);
  const wideIds = new Set(wideCards.rows.map((r) => r.id));
  const cards = [...trapCards.rows, ...others.rows, ...wideCards.rows];
  log.info({ cards: cards.length, marketplaces: cfg.marketplaces }, 'group audit: start');

  const out: string[] = [
    `# Grouping audit — ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    '',
    `${cards.length} cards (${trapCards.rows.length} easy to mix up, ${others.rows.length} most valuable, ${wideCards.rows.length} across every era), marketplaces: ${cfg.marketplaces.join(', ')}. Prices: item + shipping in EUR.`,
    'Flags: ⚠ price far from its group\'s median (under ½ or over 2×), 🔎 title word worth a look, # no card number in the title.',
    `Each group lists flagged lines first, at most ${SHOWN} lines.`,
    '',
  ];
  let flagged = 0;
  for (const [i, c] of cards.entries()) {
    const label = `${c.name} ${c.official_count ? `${c.number}/${c.official_count}` : c.number} (${c.set_name})`;
    const started = new Date();
    out.push(`## ${label}`, '');
    try {
      const fetched = (await refreshCardListings(db, cfg, c.id, { force: true, maxPages: wideIds.has(c.id) ? WIDE_PAGES : undefined })) ?? [];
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
        const lines = list.map((v) => {
          const p = price(v);
          const flags = [
            med != null && p != null && list.length >= 3 && (p < med / 2 || p > med * 2) ? '⚠' : '',
            // "gold" on a gold card (hyper rare, gold star) says nothing
            SUSPICIOUS.test(/hyper|gold|star/i.test(c.rarity ?? '') || /☆|star/i.test(c.name) ? v.title.replace(/\bgold(en)?\b/gi, ' ') : v.title) ? '🔎' : '',
            // Classic Collection and lettered cards are not written with their own number
            /classic collection/i.test(c.set_name) || /^[a-z]$/i.test(c.number) || new RegExp(`(^|[^0-9])0*${c.number.replace(/^[a-z]+0*|^0+/i, '')}([^0-9]|$)`, 'i').test(v.title) ? '' : '#',
          ].filter(Boolean).join('');
          return { flags, text: `- ${eur(p)} ${flags} ${md(v.title).slice(0, 110)}${v.deal ? ` → ${v.deal.diffPct > 0 ? '+' : ''}${v.deal.diffPct}%` : ''}` };
        });
        const groupFlagged = lines.filter((l) => l.flags).length;
        flagged += groupFlagged;
        // flagged lines first (in price order), then the rest: a stray listing in a group nearly always carries a flag
        const shown = [...lines.filter((l) => l.flags), ...lines.filter((l) => !l.flags)].slice(0, SHOWN);
        for (const l of lines) if (shown.includes(l)) out.push(l.text);
        if (list.length > SHOWN) out.push(`- … ${list.length - SHOWN} more${groupFlagged > SHOWN ? ` (${groupFlagged - SHOWN} of them flagged)` : ''}`);
        out.push('');
      }
      // what this search found that went elsewhere: another card, or no card at all
      const elsewhere = await db.execute<{ title: string; card: string | null; set_name: string | null; number: string | null; exclusion: string | null; language: string | null }>(sql`
        select l.title, oc.name as card, os.name as set_name, oc.number, l.exclusion, l.language
        from listing l left join card oc on oc.id = l.card_id left join card_set os on os.id = oc.set_id
        where l.demo = false and l.last_seen_at >= ${started} and (l.card_id is distinct from ${c.id})
        order by l.card_id nulls first, l.title limit 80`);
      if (elsewhere.rows.length) {
        out.push('Found by this search but not put on this card:', '');
        const seen = new Map<string, number>();
        for (const r of elsewhere.rows) seen.set(`${r.title}|${r.card ?? ''}|${r.number ?? ''}|${r.exclusion ?? r.language ?? ''}`, (seen.get(`${r.title}|${r.card ?? ''}|${r.number ?? ''}|${r.exclusion ?? r.language ?? ''}`) ?? 0) + 1);
        for (const r of elsewhere.rows) {
          const k = `${r.title}|${r.card ?? ''}|${r.number ?? ''}|${r.exclusion ?? r.language ?? ''}`;
          const n = seen.get(k);
          if (!n) continue;
          seen.delete(k);
          const where = r.card ? `→ ${r.card} ${r.number} (${r.set_name})` : r.exclusion ? `→ left out: ${r.exclusion}` : r.language && r.language !== 'en' ? `→ left out: ${r.language}` : '→ no card';
          out.push(`- ${md(r.title).slice(0, 100)}${n > 1 ? ` (×${n})` : ''} ${where}`);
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
