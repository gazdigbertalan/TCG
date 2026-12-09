/**
 * Live eBay measurement: how well do we find, match, grade and filter real listings, and how many hot deals
 * would we send? Fetches N cards fresh from every configured marketplace and writes measure-report.md
 * (public listing data only: titles, prices; no seller names).
 *
 *   pnpm --filter @tcg/worker measure            # 50 cards
 *   pnpm --filter @tcg/worker measure -- 20      # 20 cards
 *
 * Then the boxed sealed products (booster box, ETB, bundle) of the newest sets: 12 products.
 *
 * Costs one eBay call per card or product per marketplace (62 × 3 sites ≈ 190 of the 5 000 daily calls).
 */
import { createDb, sql } from '@tcg/db';
import {
  getCardListings, getLatestRates, getProductListings, hotDealConfigFromEnv, isHotDeal, listingsConfigFromEnv, listProducts,
  refreshCardListings, refreshProductListings, callsLast24h, type ListingView,
} from '@tcg/services';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env, log } from '../env.js';

const N = Math.max(1, Math.min(200, Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 50)));
const OUT = fileURLToPath(new URL('../../../../measure-report.md', import.meta.url));

const { db, pool } = createDb(env.databaseUrl);
const cfg = listingsConfigFromEnv();
if (cfg.source.id === 'ebay-demo' && !process.env.MEASURE_ALLOW_DEMO) {
  log.error('no eBay keys in .env (EBAY_CLIENT_ID / EBAY_CLIENT_SECRET): nothing to measure');
  process.exit(1);
}
const hot = hotDealConfigFromEnv();

interface Row {
  card: string; fetched: number; matched: number; active: number; raw: number; graded: number; unknownGrade: number;
  auctions: number; excluded: Record<string, number>; nonEnglish: number; deals: number; hot: number; errors: string[];
}

try {
  const fx = await getLatestRates(db);
  // 70 % the most valuable cards (where hot deals matter), 30 % mid-priced cards (€15–80), reproducible order
  const top = Math.ceil(N * 0.7);
  const picks = await db.execute<{ id: string; name: string; number: string; set_name: string; official_count: number | null; value: string }>(sql`
    with latest as (
      select distinct on (card_id) card_id, value from reference_price
      where grade_key = 'raw' and source = 'cardmarket' and price_type = 'trend' and currency = 'EUR'
      order by card_id, as_of_date desc
    ), ranked as (
      (select card_id, value from latest order by value desc limit ${top})
      union -- a card can be in both groups: measure it once
      (select card_id, value from latest where value between 15 and 80 order by md5(card_id::text) limit ${N - top})
    )
    select c.id, c.name, c.number, s.name as set_name, s.official_count, r.value
    from ranked r join card c on c.id = r.card_id join card_set s on s.id = c.set_id
    order by r.value desc`);
  log.info({ cards: picks.rows.length, marketplaces: cfg.marketplaces }, 'measure: start');

  const start = new Date();
  const rows: Row[] = [];
  const allViews: ListingView[] = [];
  const hotViews: ListingView[] = [];
  for (const [i, c] of picks.rows.entries()) {
    const label = `${c.name} ${c.official_count ? `${c.number}/${c.official_count}` : c.number} (${c.set_name})`;
    const row: Row = { card: label, fetched: 0, matched: 0, active: 0, raw: 0, graded: 0, unknownGrade: 0, auctions: 0, excluded: {}, nonEnglish: 0, deals: 0, hot: 0, errors: [] };
    try {
      const res = (await refreshCardListings(db, cfg, c.id, { force: true })) ?? [];
      for (const r of res) {
        row.fetched += r.fetched;
        row.matched += r.matched;
        if (r.error) row.errors.push(`${r.marketplace}: ${r.error.slice(0, 120)}`);
      }
      const ex = await db.execute<{ exclusion: string | null; language: string | null; n: number }>(sql`
        select exclusion, language, count(*)::int as n from listing
        where card_id = ${c.id} and last_seen_at >= ${start} group by exclusion, language`);
      for (const e of ex.rows) {
        if (e.exclusion) row.excluded[e.exclusion] = (row.excluded[e.exclusion] ?? 0) + e.n;
        if (e.language && e.language !== 'en') row.nonEnglish += e.n;
      }
      const views = await getCardListings(db, c.id, {
        displayCurrency: 'EUR', rates: fx.rates, deliveryCountry: cfg.deliveryCountry, landed: cfg.landed, limit: 1000,
      });
      row.active = views.length;
      for (const v of views) {
        if (v.gradeKey === 'raw') row.raw++;
        else if (v.gradeKey === 'unknown') row.unknownGrade++;
        else row.graded++;
        if (v.listingType === 'auction') row.auctions++;
        if (v.deal?.label === 'underpriced') row.deals++;
        if (isHotDeal(v, hot)) { row.hot++; hotViews.push(v); }
      }
      allViews.push(...views);
    } catch (e) {
      row.errors.push(e instanceof Error ? e.message.slice(0, 160) : String(e));
    }
    rows.push(row);
    log.info({ n: `${i + 1}/${picks.rows.length}`, card: label, fetched: row.fetched, active: row.active, hot: row.hot }, 'measure: card');
  }

  // listings this run could not tie to any catalog card
  const unmatched = await db.execute<{ title: string; marketplace_id: string }>(sql`
    select title, marketplace_id from listing where card_id is null and demo = false and last_seen_at >= ${start}
    order by md5(id::text) limit 40`);
  const unmatchedCount = (await db.execute<{ n: number }>(sql`
    select count(*)::int as n from listing where card_id is null and demo = false and last_seen_at >= ${start}`)).rows[0]!.n;

  // exclusions and other languages never get a card, so count them over everything this run fetched
  const byClass = await db.execute<{ exclusion: string | null; language: string | null; n: number }>(sql`
    select exclusion, language, count(*)::int as n from listing
    where demo = false and last_seen_at >= ${start} group by exclusion, language`);
  const excludedTotal: Record<string, number> = {};
  const languages: Record<string, number> = {};
  for (const e of byClass.rows) {
    if (e.exclusion) excludedTotal[e.exclusion] = (excludedTotal[e.exclusion] ?? 0) + e.n;
    else if (e.language && e.language !== 'en') languages[e.language] = (languages[e.language] ?? 0) + e.n;
  }
  const sum = (f: (r: Row) => number) => rows.reduce((s, r) => s + f(r), 0);
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : '—');
  const fetched = sum((r) => r.fetched);
  const active = sum((r) => r.active);
  const md = (s: string) => s.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
  const eur = (v: number | null | undefined) => (v == null ? '—' : `€${v.toFixed(2)}`);
  const seededSample = [...allViews].sort((a, b) => a.id.localeCompare(b.id)).filter((_, i) => i % Math.max(1, Math.floor(allViews.length / 60)) === 0).slice(0, 60);

  // ── sealed: boxed products of the newest sets ──
  const sealedStart = new Date();
  const boxed = (await listProducts(db, { limit: 200 })).filter((p) => p.kind !== 'booster_pack').slice(0, 12);
  const sealedRows: { name: string; fetched: number; kept: number; auctions: number; typical: number | null; lowest: number | null; hot: number; errors: string[] }[] = [];
  const sealedHot: ListingView[] = [];
  const sealedKept: ListingView[] = [];
  for (const [i, p] of boxed.entries()) {
    const row = { name: p.name, fetched: 0, kept: 0, auctions: 0, typical: null as number | null, lowest: null as number | null, hot: 0, errors: [] as string[] };
    try {
      for (const r of (await refreshProductListings(db, cfg, p.id, { force: true })) ?? []) {
        row.fetched += r.fetched;
        if (r.error) row.errors.push(`${r.marketplace}: ${r.error.slice(0, 120)}`);
      }
      const views = await getProductListings(db, p.id, { displayCurrency: 'EUR', rates: fx.rates, deliveryCountry: cfg.deliveryCountry, landed: cfg.landed });
      row.kept = views.length;
      row.auctions = views.filter((v) => v.listingType === 'auction').length;
      row.typical = views.find((v) => v.deal)?.deal?.reference.displayValue ?? null;
      const buy = views.filter((v) => v.listingType !== 'auction' && v.converted?.total != null);
      row.lowest = buy.length ? Math.min(...buy.map((v) => v.converted!.total!)) : null;
      for (const v of views) if (isHotDeal(v, hot)) { row.hot++; sealedHot.push(v); }
      sealedKept.push(...views);
    } catch (e) {
      row.errors.push(e instanceof Error ? e.message.slice(0, 160) : String(e));
    }
    sealedRows.push(row);
    log.info({ n: `${i + 1}/${boxed.length}`, product: p.name, fetched: row.fetched, kept: row.kept, hot: row.hot }, 'measure: sealed');
  }
  const sealedOut = await db.execute<{ exclusion: string | null; language: string; n: number }>(sql`
    select exclusion, language, count(*)::int as n from listing
    where demo = false and last_seen_at >= ${sealedStart} and product_id is null group by exclusion, language`);
  const sealedOutSample = await db.execute<{ title: string; exclusion: string | null; language: string }>(sql`
    select title, exclusion, language from listing where demo = false and last_seen_at >= ${sealedStart} and product_id is null
    order by md5(id::text) limit 40`);
  const sealedSample = [...sealedKept].sort((a, b) => a.id.localeCompare(b.id)).filter((_, i) => i % Math.max(1, Math.floor(sealedKept.length / 30)) === 0).slice(0, 30);

  const lines = [
    `# Holo Hunter live eBay measurement`,
    ``,
    `${start.toISOString().slice(0, 16).replace('T', ' ')} UTC · ${rows.length} cards · marketplaces: ${cfg.marketplaces.join(', ')} · delivery ${cfg.deliveryCountry}`,
    `Hot deal rule: ≥${hot.minPct}% under market, reference ≥ €${hot.minReferenceEur}, seller ≥ ${hot.minSellerFeedbackPct}%, match ≥ ${hot.minMatchConfidence}; against other asks also ≥${hot.minGapPct}% under the next-cheapest ask`,
    ``,
    `## Summary`,
    ``,
    `| | |`, `|---|---|`,
    `| eBay results fetched | ${fetched} |`,
    `| tied to a catalog card (any of the searched cards) | ${sum((r) => r.matched)} (${pct(sum((r) => r.matched), fetched)}) |`,
    `| not tied to any card (this run) | ${unmatchedCount} |`,
    `| excluded (lots, sealed, fakes, …) | ${Object.entries(excludedTotal).map(([k, n]) => `${k} ${n}`).join(', ') || '0'} |`,
    `| active comparable listings | ${active} |`,
    `| raw / graded / grade unknown | ${sum((r) => r.raw)} / ${sum((r) => r.graded)} / ${sum((r) => r.unknownGrade)} |`,
    `| auctions | ${sum((r) => r.auctions)} (${pct(sum((r) => r.auctions), active)}) |`,
    `| other languages (not compared) | ${Object.entries(languages).map(([k, n]) => `${k} ${n}`).join(', ') || '0'} |`,
    `| "under market" listings | ${sum((r) => r.deals)} |`,
    `| **hot deals right now** | **${sum((r) => r.hot)}** |`,
    `| cards with errors | ${rows.filter((r) => r.errors.length).length} |`,
    ``,
    `## Per card`,
    ``,
    `| card | fetched | matched | active | raw | graded | ? grade | auctions | excluded | deals | hot |`,
    `|---|---|---|---|---|---|---|---|---|---|---|`,
    ...rows.map((r) => `| ${md(r.card)} | ${r.fetched} | ${r.matched} | ${r.active} | ${r.raw} | ${r.graded} | ${r.unknownGrade} | ${r.auctions} | ${Object.values(r.excluded).reduce((a, b) => a + b, 0)} | ${r.deals} | ${r.hot} |`),
    ``,
    `## Hot deals (check each: real deal, wrong card, wrong grade, damaged, fake?)`,
    ``,
    `| card | grade | title | total | market | diff | gap to next ask | site |`,
    `|---|---|---|---|---|---|---|---|`,
    ...hotViews.map((v) => `| ${md(v.card.name)} ${v.card.number} | ${v.gradeKey} | ${md(v.title)} | ${eur(v.converted?.total)} | ${eur(v.deal?.reference.displayValue)} (${v.deal?.reference.source}) | ${v.deal?.diffPct}% | ${v.deal?.gapToNextPct ?? '—'}% | ${v.marketplace} |`),
    ``,
    `## Sample of matched listings (check: right card? right grade?)`,
    ``,
    `| our card | our grade | title | total | site |`,
    `|---|---|---|---|---|`,
    ...seededSample.map((v) => `| ${md(v.card.name)} ${v.card.number}${v.card.setOfficialCount ? `/${v.card.setOfficialCount}` : ''} (${md(v.card.setName)}) | ${v.gradeKey} | ${md(v.title)} | ${eur(v.converted?.total ?? v.converted?.price)} | ${v.marketplace} |`),
    ``,
    `## Sample of listings we could not tie to a card`,
    ``,
    ...unmatched.rows.map((u) => `- ${md(u.title)} (${u.marketplace_id})`),
    ``,
    `## Sealed products (boxed, newest sets)`,
    ``,
    `Hot deal rule for sealed: boxes only, ≥${hot.sealedMinPct}% under the median of the other buy-now asks and ≥${hot.minGapPct}% under the next-cheapest ask, seller ≥ ${hot.sealedMinSellerFeedbackPct}%.`,
    ``,
    `| product | fetched | kept | auctions | typical ask | lowest | hot |`,
    `|---|---|---|---|---|---|---|`,
    ...sealedRows.map((r) => `| ${md(r.name)} | ${r.fetched} | ${r.kept} | ${r.auctions} | ${eur(r.typical)} | ${eur(r.lowest)} | ${r.hot} |`),
    ``,
    `Left out: ${sealedOut.rows.map((r) => `${r.exclusion ?? (r.language !== 'en' ? `lang ${r.language}` : 'other')} ${r.n}`).join(', ') || '0'}`,
    ``,
    `### Sealed hot deals (check: real, damaged, fake, wrong product?)`,
    ``,
    `| product | title | total | typical | diff | gap to next ask | site |`,
    `|---|---|---|---|---|---|---|`,
    ...sealedHot.map((v) => `| ${md(v.card.name)} | ${md(v.title)} | ${eur(v.converted?.total)} | ${eur(v.deal?.reference.displayValue)} | ${v.deal?.diffPct}% | ${v.deal?.gapToNextPct ?? '—'}% | ${v.marketplace} |`),
    ``,
    `### Sample of kept sealed listings (check: right product, single, sealed, English?)`,
    ``,
    `| our product | title | total | site |`,
    `|---|---|---|---|`,
    ...sealedSample.map((v) => `| ${md(v.card.name)} | ${md(v.title)} | ${eur(v.converted?.total ?? v.converted?.price)} | ${v.marketplace} |`),
    ``,
    `### Sample of sealed listings left out (check: should any have been kept?)`,
    ``,
    ...sealedOutSample.rows.map((u) => `- [${u.exclusion ?? (u.language !== 'en' ? u.language : '?')}] ${md(u.title)}`),
    ``,
    `## Errors`,
    ``,
    ...rows.flatMap((r) => r.errors.map((e) => `- ${md(r.card)}: ${md(e)}`)),
    ...sealedRows.flatMap((r) => r.errors.map((e) => `- ${md(r.name)}: ${md(e)}`)),
    ``,
  ];
  lines.push('', `eBay calls in the last 24 hours (everything): ${await callsLast24h(db, 'ebay')} of ${cfg.dailyCallLimit} allowed (eBay: 5 000).`);
  writeFileSync(OUT, lines.join('\n'));
  log.info({ file: OUT, hotDeals: sum((r) => r.hot), fetched, active }, 'measure: report written');
} finally {
  await pool.end();
}
