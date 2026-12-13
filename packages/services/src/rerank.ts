/**
 * Text read off one card of a binder page decides among that card's picture guesses. The phone cuts each card out
 * of its own full-resolution photo and reads it (ML Kit), then sends only the text and the guesses' ids.
 */
import { parseScanText } from '@tcg/core';
import { sql, type Db } from '@tcg/db';
import { matchScan, type ScanCandidate } from './scan.js';
import { similarityTo } from './visual-scan.js';


export interface TextEvidence { numberMatch: boolean; totalMatch?: boolean; nameScore?: number; hpMatch?: boolean; moveHits?: number; ownMove?: boolean }

/** how strongly the text points at a card: 2 = number (with the set size, if read) and a fitting name, 1 = a clear name */
export function textStrength(t: TextEvidence | undefined, setTotalRead: boolean): number {
  if (!t) return 0;
  const name = t.nameScore ?? 0;
  if (t.numberMatch && (!setTotalRead || t.totalMatch) && name >= 0.3) return 2;
  // a clear name; its HP and two of its attacks read too tell it from another card of that name (Lugia Aquapolis
  // 80 HP, Crystal Type, Steam Blast over Lugia-EX)
  if (name >= 0.8) return 1 + (t.hpMatch ? 0.25 : 0) + ((t.moveHits ?? 0) >= 2 ? 0.25 : 0);
  // no name read, but two of its attacks, one with the HP, or one only this card name has: that card (not the printing)
  if ((t.moveHits ?? 0) >= 2 || ((t.moveHits ?? 0) >= 1 && t.hpMatch) || t.ownMove) return 1;
  return 0;
}

/** what the text read off a card agreed with: the number, the name, or its HP and attack names */
export function textBasis(t: TextEvidence | undefined, setTotalRead: boolean): 'number' | 'name' | 'hp+moves' | '' {
  if (!t) return '';
  if (t.numberMatch && (!setTotalRead || t.totalMatch) && (t.nameScore ?? 0) >= 0.3) return 'number';
  if ((t.nameScore ?? 0) >= 0.8) return 'name';
  if ((t.moveHits ?? 0) >= 2 || ((t.moveHits ?? 0) >= 1 && t.hpMatch) || t.ownMove) return 'hp+moves';
  return '';
}

/**
 * The guesses in the order to show: unchanged, unless the text points clearly more at a lower guess than at the
 * first one; then the first guess (in picture order) with the strongest text evidence moves to the top. The text
 * never brings in a card the picture did not suggest.
 */
export function rerankOrder(ids: string[], evidence: Map<string, TextEvidence>, setTotalRead: boolean, firstFits = false): string[] {
  const strength = ids.map((id) => textStrength(evidence.get(id), setTotalRead));
  const best = Math.max(0, ...strength);
  if (!best || strength[0] === best) return ids;
  // a name fragment that fits the first guess ("blaziken x" on Blaziken ex) confirms it: only a read card number
  // may move another card up (otherwise plain "Blaziken" won on the closer spelling)
  if (firstFits && best < 2) return ids;
  const i = strength.indexOf(best);
  return [ids[i]!, ...ids.filter((_, k) => k !== i)];
}

export async function rerankByText(db: Db, ids: string[], lines: string[], image?: Buffer): Promise<{ order: string[]; read: string; changed: boolean; added?: ScanCandidate[]; why?: string; fromRank?: number }> {
  const parsed = parseScanText(lines);
  const read = [parsed.names[0], parsed.number ? `${parsed.number}${parsed.setTotal ? `/${parsed.setTotal}` : ''}` : ''].filter(Boolean).join(' · ');
  if (!ids.length || (!parsed.names.length && !parsed.number)) return { order: ids, read, changed: false };
  const found = (await matchScan(db, parsed, 60)).candidates;
  const evidence = new Map(found.map((c) => [c.id, { ...c }] as const));
  // an attack read off the card that, among the picture's own guesses, only cards of one name have ("Sky Return":
  // Shaymin EX, though Emolga has it too, is not among them): that card
  // (read with at most one letter wrong: "arisis vine" for Crisis Vine, the picture's guesses being the only
  // attacks it is compared with; and no card of another name among the guesses has a matching attack)
  // Only once the whole catalog has its attack names: while some cards still lack them, "only this card has it"
  // can be wrong (a guess without its attacks loaded looks like it has none)
  if (await attacksLoaded(db)) {
    for (const id of await ownAttackAmong(db, ids, lines)) {
      const e = evidence.get(id) ?? ({ id, numberMatch: false } as ScanCandidate);
      evidence.set(id, { ...e, ownMove: true });
    }
  } else {
    for (const [id, e] of evidence) if (e.ownMove) evidence.set(id, { ...e, ownMove: false });
  }
  const firstFits = await firstGuessFits(db, ids[0]!, parsed.names, lines, parsed.hp);
  const order = rerankOrder(ids, evidence, !!parsed.setTotal, firstFits);
  // why the order changed and where the new first guess stood among the picture's guesses (beyond 10: only the
  // longer list of 50 had it)
  if (order[0] !== ids[0]) return { order, read, changed: true, why: textBasis(evidence.get(order[0]!), !!parsed.setTotal) || 'text', fromRank: ids.indexOf(order[0]!) + 1 };
  // Name, HP and two attacks of a card read off it ("lugia", "80 HP", "Crystal Type", "Steam Blast": Lugia
  // Aquapolis 149 and its reprint) that none of the picture's guesses has all of: those cards come in, and the
  // picture picks among them
  if (image && !firstFits) {
    const strong = (c: ScanCandidate | undefined) => !!c && (c.nameScore ?? 0) >= 0.8 && !!c.hpMatch && (c.moveHits ?? 0) >= 2;
    const outside = found.filter((c) => strong(c) && !ids.includes(c.id) && c.imageUrl);
    if (outside.length && !ids.some((id) => strong(evidence.get(id)))) {
      const r = await bringIn(db, image, ids, outside);
      if (r) return { order: r.order, read, changed: true, added: r.added, why: 'hp+moves', fromRank: ids.indexOf(r.added[0]!.id) + 1 };
    }
  }
  // The text names a card none of the picture's guesses is ("gldewgong" when glare in the sleeve hid it from the
  // picture match): the printings of that name come in, and the cut-out picture decides among them. Only cards
  // of the read name can come in, so the text never brings in an unrelated card.
  const anyFits = ids.some((id) => textStrength(evidence.get(id), !!parsed.setTotal) > 0);
  if (!image || firstFits || anyFits) return { order, read, changed: false };
  // the Pokémon (or trainer) the text names: a 4+ letter word of the best text match's name that the read text
  // contains, OCR noise and all ("gldewgong" → dewgong, "salamencex" → salamence); every card with it in its name
  // is a candidate (Salamence, Salamence ex, Mega Salamence ex…), and the picture picks among them
  // Two ability / attack names of one card read off the cut-out ("initialization", "volt cyclone" on Iron Thorns ex)
  // when its name was not readable: that card's printings come in, and the picture picks among them
  const byMoves = found.find((c) => ((c.moveHits ?? 0) >= 2 || c.ownMove) && !ids.includes(c.id));
  if (byMoves) {
    const fam = (await matchScan(db, { names: [byMoves.name] }, 40)).candidates.filter((c) => c.imageUrl && c.name === byMoves.name);
    const r = await bringIn(db, image, ids, fam.length ? fam : [byMoves]);
    if (r) return { order: r.order, read, changed: true, added: r.added, why: 'moves', fromRank: ids.indexOf(r.added[0]!.id) + 1 };
  }
  const best = found[0];
  if (!best || (best.nameScore ?? 0) < 0.5) return { order, read, changed: false };
  const readText = parsed.names.join(' ').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const core = tokens(best.name).filter((w) => w.length >= 4 && !SUFFIX.has(w) && readContains(readText, w)).sort((x, y) => y.length - x.length)[0];
  if (!core) return { order, read, changed: false };
  const all = (await matchScan(db, { names: [core] }, 80)).candidates.filter((c) => c.imageUrl && tokens(c.name).includes(core));
  // card-kind words read with it ("mega", "ex", "vmax") narrow the family when some cards carry them all
  const kinds = tokens(parsed.names.join(' ')).filter((w) => SUFFIX.has(w));
  const narrowed = all.filter((c) => kinds.every((k) => tokens(c.name).includes(k)));
  const family = narrowed.length ? narrowed : all;
  if (!family.length) return { order, read, changed: false };
  const r = await bringIn(db, image, ids, family);
  if (!r) return { order, read, changed: false };
  return { order: r.order, read, changed: true, added: r.added, why: 'named', fromRank: ids.indexOf(r.added[0]!.id) + 1 };
}

/** the cut-out picture picks among the cards the text brought in; they must look about as much like it as the
 *  picture's first guess does (a word read off an attack, "aura jab", must not replace a card the picture found) */
async function bringIn(db: Db, image: Buffer, ids: string[], family: ScanCandidate[]): Promise<{ order: string[]; added: ScanCandidate[] } | null> {
  const sim = await similarityTo(db, image, [ids[0]!, ...family.map((c) => c.id)]);
  const added = family.filter((c) => sim.has(c.id)).sort((x, y) => sim.get(y.id)! - sim.get(x.id)!).slice(0, 3);
  if (!added.length || sim.get(added[0]!.id)! < (sim.get(ids[0]!) ?? 0) - NAMED_SLACK) return null;
  return { order: [...added.map((c) => c.id), ...ids.filter((id) => !added.some((c) => c.id === id))], added };
}

/** how much less (sum of both models' cosine) the named card may look like the cut-out than the first guess */
const NAMED_SLACK = Number(process.env.NAMED_SLACK ?? 0.08);

/** the read text holds the word, or (6+ letters) the word with one letter misread: "manectrit" for manectric */
function readContains(text: string, w: string): boolean {
  if (text.includes(w)) return true;
  if (w.length < 6) return false;
  for (let i = 0; i + w.length <= text.length; i++) {
    let miss = 0;
    for (let j = 0; j < w.length && miss <= 1; j++) if (text[i + j] !== w[j]) miss++;
    if (miss <= 1) return true;
  }
  return false;
}

const tokens = (n: string) => n.toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
const SUFFIX = new Set(['ex', 'gx', 'v', 'vmax', 'vstar', 'break', 'lv', 'prime', 'mega', 'tag', 'team']);

/**
 * Whether the read name fits the first guess: it shares a word of 4+ letters with it, and every card-kind word it
 * shows (ex, GX, V, VMAX…) is in the guess's name too. "blaziken x" fits Blaziken ex; "sylveon ex" does not fit
 * Sylveon VMAX, so there the text may still move Sylveon ex up.
 */
export function nameFits(read: string, cardName: string): boolean {
  const have = tokens(cardName), got = tokens(read);
  // OCR glues stray letters on ("wzoroark"): a word inside the other counts
  const shares = got.some((w) => w.length >= 4 && have.some((h) => h.length >= 4 && (w.includes(h) || h.includes(w))));
  return shares && got.filter((w) => SUFFIX.has(w)).every((w) => have.includes(w));
}

/**
 * Whether the read text confirms the first guess: its name fits, or one of its ability / attack names is on the
 * card ("hydro splash" on Wishiwashi ex). A name that crept in from the next card in the binder ("decidueye ex")
 * must not replace a guess whose own attack was read.
 */
async function firstGuessFits(db: Db, id: string, names: string[], lines: string[] = [], hp?: number): Promise<boolean> {
  const r = await db.execute<{ name: string; moves: string[] | null; hp: number | null }>(sql`select name, moves, hp from card where id = ${id}::uuid`);
  const name = String(r.rows[0]?.name ?? '');
  const text = lines.join(' ').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const ownMove = (r.rows[0]?.moves ?? []).some((m) => {
    const w = m.toLowerCase().replace(/[^a-z0-9]+/g, '');
    return w.length >= 6 && readContains(text, w);
  });
  if (ownMove) return true;
  // the name fits ("lugia" on Lugia-EX), but the HP read is another (80, Lugia-EX has 180) and none of its attacks
  // was read: the name alone does not confirm it
  const firstHp = r.rows[0]?.hp;
  if (hp && firstHp && hp !== firstHp) return false;
  return names.some((n) => nameFits(n, name));
}

/**
 * The picture's guesses that an attack read off the card names: an attack of 8+ letters that one of the lines
 * holds, at most one letter misread, when the guesses with such an attack all share one name and every other
 * name's attacks are clearly further off (3+ letters). Only the guesses' own attacks are compared, so a misread
 * word cannot hit one of the catalog's other cards; the rule box ("Mega Evolution rule") is not an attack line.
 */
async function ownAttackAmong(db: Db, ids: string[], lines: string[]): Promise<string[]> {
  const text = lines
    .filter((l) => !/\brule\b|knocked out|turn ends|prize/i.test(l))
    .map((l) => ` ${l.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ' ').trim()} `);
  if (!ids.length || !text.some((t) => t.trim().length >= 8)) return [];
  const r = await db.execute<{ id: string; name: string; moves: string[] | null }>(sql`
    select id, name, moves from card where id = any(array[${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}])`);
  const off = (c: { moves: string[] | null }) => Math.min(9, ...(c.moves ?? []).map((m) => {
    const w = m.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ' ').trim();
    return w.length >= 8 ? Math.min(9, ...text.map((t) => lettersOff(t, w))) : 9;
  }));
  const rows = r.rows.map((c) => ({ ...c, off: off(c) }));
  const hit = rows.filter((c) => c.off <= 1);
  const names = new Set(hit.map((c) => c.name));
  if (names.size !== 1) return [];
  // the runner-up must be clearly worse: another name's attack two letters off is too close to tell
  if (rows.some((c) => !names.has(c.name) && c.off <= 2)) return [];
  return hit.map((c) => c.id);
}

/** the fewest letters that differ between the words and a same-length run of whole words in the line */
function lettersOff(line: string, w: string): number {
  if (line.includes(` ${w} `)) return 0;
  const L = w.length + 2;
  let best = 9;
  for (let i = 0; i + L <= line.length; i++) {
    if (line[i] !== ' ' || line[i + L - 1] !== ' ') continue;
    let miss = 0;
    for (let j = 0; j < w.length && miss < best; j++) if (line[i + 1 + j] !== w[j]) miss++;
    best = Math.min(best, miss);
  }
  return best;
}

/** attack names were first saved with the card detail then; a card fetched before has none yet */
const ATTACKS_SINCE = process.env.ATTACKS_SINCE ?? '2026-12-12T23:00:00Z';
let attacksCheck: { at: number; ok: boolean } | null = null;

/** whether (nearly) every card's detail was fetched since attack names are saved; checked every 10 minutes */
async function attacksLoaded(db: Db): Promise<boolean> {
  if (attacksCheck && Date.now() - attacksCheck.at < 10 * 60_000) return attacksCheck.ok;
  const r = await db.execute<{ share: number }>(sql`
    select (count(*) filter (where enriched_at >= ${ATTACKS_SINCE}::timestamptz))::float / greatest(count(*), 1) as share from card`);
  attacksCheck = { at: Date.now(), ok: Number(r.rows[0]?.share ?? 0) >= 0.97 };
  return attacksCheck.ok;
}
