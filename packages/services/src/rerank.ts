/**
 * Text read off one card of a binder page decides among that card's picture guesses. The phone cuts each card out
 * of its own full-resolution photo and reads it (ML Kit), then sends only the text and the guesses' ids.
 */
import { parseScanText } from '@tcg/core';
import { sql, type Db } from '@tcg/db';
import { matchScan } from './scan.js';

export interface TextEvidence { numberMatch: boolean; totalMatch?: boolean; nameScore?: number }

/** how strongly the text points at a card: 2 = number (with the set size, if read) and a fitting name, 1 = a clear name */
export function textStrength(t: TextEvidence | undefined, setTotalRead: boolean): number {
  if (!t) return 0;
  const name = t.nameScore ?? 0;
  if (t.numberMatch && (!setTotalRead || t.totalMatch) && name >= 0.3) return 2;
  if (name >= 0.8) return 1;
  return 0;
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

export async function rerankByText(db: Db, ids: string[], lines: string[]) {
  const parsed = parseScanText(lines);
  const read = [parsed.names[0], parsed.number ? `${parsed.number}${parsed.setTotal ? `/${parsed.setTotal}` : ''}` : ''].filter(Boolean).join(' · ');
  if (!ids.length || (!parsed.names.length && !parsed.number)) return { order: ids, read, changed: false };
  const evidence = new Map((await matchScan(db, parsed, 60)).candidates.map((c) => [c.id, c] as const));
  const order = rerankOrder(ids, evidence, !!parsed.setTotal, await firstGuessFits(db, ids[0]!, parsed.names));
  return { order, read, changed: order[0] !== ids[0] };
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

async function firstGuessFits(db: Db, id: string, names: string[]): Promise<boolean> {
  if (!names.length) return false;
  const r = await db.execute<{ name: string }>(sql`select name from card where id = ${id}::uuid`);
  const name = String(r.rows[0]?.name ?? '');
  return names.some((n) => nameFits(n, name));
}
