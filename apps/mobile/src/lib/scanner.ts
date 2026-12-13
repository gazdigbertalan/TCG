import { Image, Platform } from 'react-native';

/**
 * Camera and on-device OCR are native modules that older app builds do not have: load them lazily so
 * the rest of the app keeps working there (the scan screen then offers typing instead).
 */
type CameraModule = typeof import('expo-camera');
type OcrModule = typeof import('expo-text-extractor');

let camera: CameraModule | null = null;
let ocr: OcrModule | null = null;
if (Platform.OS !== 'web') {
  try { camera = require('expo-camera') as CameraModule; } catch { camera = null; }
  try { ocr = require('expo-text-extractor') as OcrModule; } catch { ocr = null; }
}

export const cameraModule = camera;
export const ocrModule = ocr;
/** true when this build can scan with the camera */
export const canScan = !!camera && !!ocr && ocr.isSupported;

type PickerModule = typeof import('expo-image-picker');
let picker: PickerModule | null = null;
if (Platform.OS !== 'web') {
  try { picker = require('expo-image-picker') as PickerModule; } catch { picker = null; }
}
/** true when this build can read text from a picture in the gallery */
export const canReadPictures = !!picker && !!ocr && ocr.isSupported;

/** Text read from a picture: lines in reading order (blocks split on line breaks). */
export async function readPicture(uri: string): Promise<string[]> {
  if (!ocr) return [];
  const blocks = await ocr.extractTextFromImage(uri);
  return blocks.flatMap((b) => b.split(/\r?\n/)).map((l) => l.trim()).filter(Boolean);
}

/** Let the user choose a picture (system photo picker, no storage permission) and read its text; null = cancelled. */
export async function pickAndReadPicture(): Promise<{ uri: string; lines: string[] } | null> {
  if (!picker) return null;
  const res = await picker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: false });
  const uri = res.canceled ? null : res.assets[0]?.uri;
  if (!uri) return null;
  return { uri, lines: await readPicture(uri) };
}

/** Let the user choose several pictures at once (up to `max`); [] = cancelled. Text is read later, one by one. */
export async function pickPictures(max = 30): Promise<{ uri: string; name: string }[]> {
  if (!picker) return [];
  const res = await picker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: true, selectionLimit: max, orderedSelection: true });
  if (res.canceled) return [];
  return res.assets.slice(0, max).map((a, i) => ({ uri: a.uri, name: a.fileName ?? `${i + 1}. kép` }));
}

/**
 * Each card of a picture of several, cut out of the full-resolution picture (its box, no margin), as image
 * files for the on-device OCR. quads are the server's corners (0–1 of the picture); null where it cannot be made.
 */
export async function cardCutouts(uri: string, quads: ({ x: number; y: number }[] | undefined)[]): Promise<(string | null)[]> {
  if (!manipulator) return quads.map(() => null);
  const { manipulateAsync, SaveFormat } = manipulator;
  try {
    // the picture upright (as sent to the server, so the corners fit), at full size
    const full = await manipulateAsync(uri, [], { compress: 1, format: SaveFormat.JPEG });
    const out: (string | null)[] = [];
    for (const q of quads) {
      if (!q || q.length !== 4) { out.push(null); continue; }
      // no margin, and a leaning box cut halfway between its outer and inner upright box: the next card in a binder
      // must not get into the text read (its name was read as this card's)
      const [tl, tr, br, bl] = q.map((p) => ({ x: p.x * full.width, y: p.y * full.height }));
      const mid = (outer: number, inner: number) => (outer + inner) / 2;
      const l = mid(Math.min(tl!.x, bl!.x), Math.max(tl!.x, bl!.x)), r = mid(Math.max(tr!.x, br!.x), Math.min(tr!.x, br!.x));
      const t = mid(Math.min(tl!.y, tr!.y), Math.max(tl!.y, tr!.y)), b = mid(Math.max(bl!.y, br!.y), Math.min(bl!.y, br!.y));
      const left = Math.max(0, l), top = Math.max(0, t);
      const width = Math.min(full.width - left, r - l), height = Math.min(full.height - top, b - t);
      if (width < 20 || height < 20) { out.push(null); continue; }
      try {
        const c = await manipulateAsync(full.uri, [{ crop: { originX: left, originY: top, width, height } }], { compress: 0.9, format: SaveFormat.JPEG });
        out.push(c.uri);
      } catch { out.push(null); }
    }
    return out;
  } catch {
    return quads.map(() => null);
  }
}

/** A cut-out card as a small JPEG (base64), for the server to compare with the printings its text names. */
export async function smallCardPhoto(uri: string): Promise<string | null> {
  if (!manipulator) return null;
  try {
    const r = await manipulator.manipulateAsync(uri, [{ resize: { width: 320 } }], { compress: 0.8, format: manipulator.SaveFormat.JPEG, base64: true });
    return r.base64 ?? null;
  } catch {
    return null;
  }
}

type ManipulatorModule = typeof import('expo-image-manipulator');
let manipulator: ManipulatorModule | null = null;
if (Platform.OS !== 'web') {
  try { manipulator = require('expo-image-manipulator') as ManipulatorModule; } catch { manipulator = null; }
}
/** true when this build can send the photo itself to the image matcher (else only the text read off it) */
export const canMatchImage = !!manipulator;

/** The scan frame on screen: its size and the camera preview's (the preview fills it, cover-scaled). */
export interface ScanFrame { w: number; h: number; viewW: number; viewH: number }

/**
 * The card in a photo as a small JPEG (base64) for the image matcher: cropped to the scan frame (with a little
 * margin) when the photo came from the camera, the whole picture otherwise. null when it cannot be made.
 */
export async function cardPhoto(uri: string, frame?: ScanFrame, width?: number): Promise<string | null> {
  if (!manipulator) return null;
  const { manipulateAsync, SaveFormat } = manipulator;
  try {
    // never enlarged (it adds nothing), and saved as few times as possible
    const orig = await new Promise<{ w: number; h: number }>((ok) => Image.getSize(uri, (w, h) => ok({ w, h }), () => ok({ w: Infinity, h: 0 })));
    const want = Math.max(1000, width ?? 0);
    const first = await manipulateAsync(uri, orig.w > want ? [{ resize: { width: want } }] : [], { compress: 0.95, format: SaveFormat.JPEG });
    const actions: import('expo-image-manipulator').Action[] = [];
    const { width: w, height: h } = first;
    // a picture turned the other way than the screen: where the frame lies is unknown, so keep it whole
    if (frame && (h >= w) === (frame.viewH >= frame.viewW)) {
      const scale = Math.max(w / frame.viewW, h / frame.viewH);
      const cw = Math.min(w, frame.w * scale * 1.12), ch = Math.min(h, frame.h * scale * 1.12);
      actions.push({ crop: { originX: Math.max(0, (w - cw) / 2), originY: Math.max(0, (h - ch) / 2), width: cw, height: ch } });
    }
    // a gallery picture keeps more detail: the server has to find the card in it, and a small card in a
    // 448 px picture loses too much (28 test photos: 18 right at 448 px, 22 at 768 px)
    // the camera's framed cut-out is brought to the size the server expects; a gallery picture is only made smaller
    const target = width ?? (frame ? 448 : 768);
    // a picture of several cards fits a target × target box (the server reads it no larger): a tall phone
    // screenshot 2048 px wide was 4800 px high, too large to send, and the scan fell back to one card
    if (width && h > w && h > target) actions.push({ resize: { height: target } });
    else if (actions.length || w > target) actions.push({ resize: { width: target } });
    const out = await manipulateAsync(first.uri, actions, { compress: 0.8, format: SaveFormat.JPEG, base64: true });
    return out.base64 ?? null;
  } catch {
    return null;
  }
}
