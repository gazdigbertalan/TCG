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
