/**
 * Text read off one card of a binder page decides among that card's picture guesses. The phone cuts each card out
 * of its own full-resolution photo and reads it (ML Kit), then sends only the text and the guesses' ids.
 */
import { parseScanText } from '@tcg/core';
import type { Db } from '@tcg/db';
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
export function rerankOrder(ids: string[], evidence: Map<string, TextEvidence>, setTotalRead: boolean): string[] {
  const strength = ids.map((id) => textStrength(evidence.get(id), setTotalRead));
  const best = Math.max(0, ...strength);
  if (!best || strength[0] === best) return ids;
  const i = strength.indexOf(best);
  return [ids[i]!, ...ids.filter((_, k) => k !== i)];
}

export async function rerankByText(db: Db, ids: string[], lines: string[]) {
  const parsed = parseScanText(lines);
  const read = [parsed.names[0], parsed.number ? `${parsed.number}${parsed.setTotal ? `/${parsed.setTotal}` : ''}` : ''].filter(Boolean).join(' · ');
  if (!ids.length || (!parsed.names.length && !parsed.number)) return { order: ids, read, changed: false };
  const evidence = new Map((await matchScan(db, parsed, 60)).candidates.map((c) => [c.id, c] as const));
  const order = rerankOrder(ids, evidence, !!parsed.setTotal);
  return { order, read, changed: order[0] !== ids[0] };
}
