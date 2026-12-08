import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json stays the base (it holds the EAS project id after `eas init`); native plugins that need
 * options are added here so app.json does not have to change.
 */
// Firebase (Android push): EAS builds get google-services.json from the GOOGLE_SERVICES_JSON file variable
// set on expo.dev; a local copy next to this file works too. Without it the app builds, just without push.
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? (existsSync(join(__dirname, 'google-services.json')) ? './google-services.json' : undefined);

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  android: { ...config.android, ...(googleServicesFile ? { googleServicesFile } : {}) },
  plugins: [
    ...(config.plugins ?? []),
    // card scanner: photos only, no video, no microphone, no barcodes
    ['expo-camera', {
      cameraPermission: 'TCG Radar uses the camera to scan your cards and look up their prices.',
      microphonePermission: false,
      recordAudioAndroid: false,
      barcodeScannerEnabled: false,
    }],
    // pictures from the gallery for card recognition and price checks: the system photo picker. Its camera
    // option stays unset: `false` would block the CAMERA permission the scanner needs.
    ['expo-image-picker', {
      photosPermission: 'TCG Radar reads the card name and price from the picture you choose.',
      microphonePermission: false,
    }],
    // "Is this a good price?": posts and screenshots shared from other apps
    ['expo-share-intent', {
      androidIntentFilters: ['text/*', 'image/*'],
      iosActivationRules: {
        NSExtensionActivationSupportsText: true,
        NSExtensionActivationSupportsWebURLWithMaxCount: 1,
        NSExtensionActivationSupportsImageWithMaxCount: 1,
      },
    }],
  ],
});
