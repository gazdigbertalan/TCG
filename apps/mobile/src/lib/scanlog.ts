/**
 * Scanner test mode: a hidden switch (tap the version on Profile 7 times). In test mode the scanner never opens a card
 * by itself; after every scan it asks how it did, and the answers go to a log on the phone that can be shared as CSV.
 */
import { File, Paths } from 'expo-file-system';
import { Share } from 'react-native';
import { store } from './storage';

export type ScanVerdict = 'first' | 'second' | 'third' | 'none';

export interface ScanLogEntry {
  at: string;
  source: 'camera' | 'gallery';
  read: string;
  confident: boolean;
  similarity: number | null;
  /** answered by the picture or by the text only (picture match failed or timed out) */
  via?: 'image' | 'text';
  ms?: number;
  candidates: string[];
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

const VERDICT: Record<ScanVerdict, string> = { first: 'jo elsore', second: '2. tipp', third: '3. tipp', none: 'nincs a 3 kozott' };

/** One row per scan; semicolons so Excel opens it directly. */
export function scanLogCsv(all: ScanLogEntry[]): string {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = 'sorszam;ido;forras;kiolvasott;eredmeny;magabiztos;rossz_lapot_nyitott_volna;hasonlosag;mi_alapjan;ido_mp;tipp1;tipp2;tipp3;megjegyzes';
  const rows = all.map((e, i) => [
    i + 1, q(e.at), e.source === 'camera' ? 'kamera' : 'galeria', q(e.read), VERDICT[e.verdict], e.confident ? 'igen' : 'nem',
    e.confident && e.verdict !== 'first' ? 'IGEN' : 'nem', e.similarity?.toFixed(3) ?? '',
    e.via === 'image' ? 'kep' : e.via === 'text' ? 'csak szoveg' : '', e.ms != null ? (e.ms / 1000).toFixed(1).replace('.', ',') : '',
    q(e.candidates[0]), q(e.candidates[1]), q(e.candidates[2]), q(e.note),
  ].join(';'));
  return [head, ...rows].join('\n');
}

export function scanLogSummary(all: ScanLogEntry[]) {
  const n = all.length;
  const first = all.filter((e) => e.verdict === 'first').length;
  const top3 = all.filter((e) => e.verdict !== 'none').length;
  const wrongOpen = all.filter((e) => e.confident && e.verdict !== 'first').length;
  const pct = (x: number) => (n ? `${Math.round((100 * x) / n)}%` : '—');
  const textOnly = all.filter((e) => e.via === 'text').length;
  return `${n} beolvasás · elsőre jó: ${first} (${pct(first)}) · top 3: ${top3} (${pct(top3)}) · rossz lapot nyitott volna: ${wrongOpen}`
    + (textOnly ? ` · csak szöveg alapján (a képes felismerés nem válaszolt időben): ${textOnly}` : '');
}

export async function shareScanLog() {
  const all = await readScanLog();
  await Share.share({ title: 'Holo Hunter szkennerteszt', message: `${scanLogSummary(all)}\n\n${scanLogCsv(all)}` });
}
