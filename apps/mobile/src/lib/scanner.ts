import { Platform } from 'react-native';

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
