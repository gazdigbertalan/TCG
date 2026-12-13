/**
 * Scanner test mode: a hidden switch (tap the version on Profile 7 times). In test mode the scanner never opens a card
 * by itself; after every scan it asks how it did, and the answers go to a log on the phone that can be shared as CSV.
 */
import { File, Paths } from 'expo-file-system';
import { Share } from 'react-native';
import { store } from './storage';

/**
 * How a scan did, judged by the tester on the exact printing (name, set and number):
 * first/second/third = the exact card at that place; name1 = the name is right first but no guess is the right
 * printing; name = the name is among the guesses but no guess is the right printing; none = not even the name;
 * missed = a card in the picture the scanner did not find at all.
 */
export type ScanVerdict = 'first' | 'second' | 'third' | 'name1' | 'name' | 'none' | 'missed';

export interface ScanLogEntry {
  at: string;
  source: 'camera' | 'gallery';
  read: string;
  confident: boolean;
  similarity: number | null;
  /** answered by the picture or by the text only (picture match failed or timed out) */
  via?: 'image' | 'text';
  /** what decided the first guess: kep, kep+szoveg (the card's text reordered the picture's guesses),
   * szoveg (the text named the card, the picture picked the printing), csak szoveg */
  basis?: string;
  /** this card's own time, ms (its share of the picture's request, plus its own reading) */
  ms?: number;
  /** the whole picture's request, ms */
  batchMs?: number;
  /** the first guess before the card's text changed the order */
  before?: string;
  /** the tester marked that first guess as the exact card: the text spoiled it */
  beforeRight?: boolean;
  /** what the text agreed with when it changed the order: lapszam, nev, HP+tamadas, nev (kepes tippek kozott nem volt) */
  textWhy?: string;
  /** where the new first guess stood among the picture's guesses (above 10: only the list of 50 had it; 0: not at all) */
  fromRank?: number;
  candidates: string[];
  /** the first guess's price as the app shows it (e.g. "118.80 EUR cardmarket"), to check against Cardmarket */
  price1?: string;
  verdict: ScanVerdict;
  note?: string;
}

const KEY = 'scanTestMode';
const file = () => new File(Paths.document, 'scan-test-log.json');

export const isScanTestMode = async () => (await store.get(KEY)) === '1';
export const setScanTestMode = (on: boolean) => store.set(KEY, on ? '1' : '0');

export async function readScanLog(): Promise<ScanLogEntry[]> {
  try {
    const f = file();
    return f.exists ? (JSON.parse(await f.text()) as ScanLogEntry[]) : [];
  } catch {
    return [];
  }
}

export async function addScanLog(e: ScanLogEntry) {
  const all = await readScanLog();
  all.push(e);
  const f = file();
  if (!f.exists) f.create();
  await f.write(JSON.stringify(all));
}

export async function clearScanLog() {
  const f = file();
  if (f.exists) f.delete();
}

const VERDICT: Record<ScanVerdict, string> = {
  first: 'pontos', second: 'pontos 2. tipp', third: 'pontos 3. tipp', name1: 'nev_helyes_kiadas_hibas',
  name: 'nev_top3_kiadas_nincs_top3', none: 'nincs_top3', missed: 'nem_detektalt',
};
const RANK: Partial<Record<ScanVerdict, number>> = { first: 0, second: 1, third: 2 };
const cardName = (label: string | undefined) => (label ?? '').split(' | ')[0]!.trim().toLowerCase();

/** the right card's name is the first guess / among the guesses (the tester judged the printing) */
function nameLevel(e: ScanLogEntry): { first: boolean; top3: boolean } {
  const r = RANK[e.verdict];
  if (r != null) return { first: r === 0 || cardName(e.candidates[0]) === cardName(e.candidates[r]), top3: true };
  if (e.verdict === 'name1') return { first: true, top3: true };
  if (e.verdict === 'name') return { first: false, top3: true };
  return { first: false, top3: false };
}

/** the text changed the first guess: fixed it (now the exact card), broke it (the old first was the exact card) */
function textEffect(e: ScanLogEntry): 'fixed' | 'broke' | '' {
  if (!e.before || e.before === e.candidates[0]) return '';
  if (e.beforeRight) return 'broke';
  if (e.verdict === 'first') return 'fixed';
  const r = RANK[e.verdict];
  return r != null && e.candidates[r] === e.before ? 'broke' : '';
}

const sec = (ms?: number) => (ms != null ? (ms / 1000).toFixed(1).replace('.', ',') : '');

/** One row per card (missed cards too); semicolons so Excel opens it directly. */
export function scanLogCsv(all: ScanLogEntry[]): string {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = 'sorszam;ido;forras;kiolvasott;eredmeny;nev_elso;nev_top3;magabiztos;rossz_lapot_nyitott_volna;hasonlosag;mi_alapjan;ido_mp;koteg_mp;szoveg_hatasa;szoveg_alapja;kepes_helyezes;tipp1;tipp2;tipp3;tipp1_ar;szoveg_elotti_tipp1;megjegyzes';
  const rows = all.map((e, i) => {
    const nl = nameLevel(e), fx = textEffect(e);
    return [
      i + 1, q(e.at), e.source === 'camera' ? 'kamera' : 'galeria', q(e.read), VERDICT[e.verdict], nl.first ? 'igen' : 'nem', nl.top3 ? 'igen' : 'nem',
      e.confident ? 'igen' : 'nem', e.confident && e.verdict !== 'first' ? 'IGEN' : 'nem', e.similarity?.toFixed(3) ?? '',
      e.basis ?? (e.via === 'image' ? 'kep' : e.via === 'text' ? 'csak szoveg' : ''), sec(e.ms), sec(e.batchMs),
      fx === 'fixed' ? 'javitotta' : fx === 'broke' ? 'elrontotta' : '', q(e.textWhy), e.fromRank ?? '',
      q(e.candidates[0]), q(e.candidates[1]), q(e.candidates[2]), q(e.price1 ?? ''), q(e.before !== e.candidates[0] ? e.before : ''), q(e.note),
    ].join(';');
  });
  return [head, ...rows].join('\n');
}

export function scanLogSummary(all: ScanLogEntry[]) {
  const n = all.length;
  const found = all.filter((e) => e.verdict !== 'missed');
  const nl = all.map(nameLevel);
  const exact1 = all.filter((e) => e.verdict === 'first').length;
  const exact3 = all.filter((e) => RANK[e.verdict] != null).length;
  const sureRight = all.filter((e) => e.confident && e.verdict === 'first').length;
  const sureWrong = all.filter((e) => e.confident && e.verdict !== 'first').length;
  const fixed = all.filter((e) => textEffect(e) === 'fixed').length, broke = all.filter((e) => textEffect(e) === 'broke').length;
  const textOnly = all.filter((e) => e.via === 'text').length;
  const pct = (x: number) => (n ? `${Math.round((100 * x) / n)}%` : '—');
  return `${n} lap (megtalálva ${found.length}) · pontos elsőre: ${exact1} (${pct(exact1)}) · pontos top 3: ${exact3} (${pct(exact3)})`
    + ` · név elsőre: ${nl.filter((x) => x.first).length} · név top 3: ${nl.filter((x) => x.top3).length}`
    + ` · biztos és jó: ${sureRight} · rossz lapot nyitott volna: ${sureWrong} · szöveg javította: ${fixed}, elrontotta: ${broke}`
    + (fixed ? ` (ebből a 10. hely mögül, csak az 50-es listából: ${all.filter((e) => textEffect(e) === 'fixed' && (e.fromRank ?? 0) > 10).length}`
      + `, HP+támadás alapján: ${all.filter((e) => textEffect(e) === 'fixed' && e.textWhy === 'HP+tamadas').length})` : '')
    + (textOnly ? ` · csak szöveg alapján (a képes felismerés nem válaszolt időben): ${textOnly}` : '');
}

export async function shareScanLog() {
  const all = await readScanLog();
  await Share.share({ title: 'Holo Hunter szkennerteszt', message: `${scanLogSummary(all)}\n\n${scanLogCsv(all)}` });
}
