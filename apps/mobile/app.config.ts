import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json stays the base (it holds the EAS project id after `eas init`); native plugins that need
 * options are added here so app.json does not have to change.
 */
// Firebase (Android push): EAS builds get google-services.json from the GOOGLE_SERVICES_JSON file variable
// set on expo.dev; a local copy next to this file works too. Without it the app builds, just without push.
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? ((require('fs') as { existsSync(p: string): boolean }).existsSync('./google-services.json') ? './google-services.json' : undefined);

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  // the public name ('TCG Radar' is another company's app); slug, scheme and package id stay, so the EAS project,
  // Firebase, sign-in redirects and installed copies keep working
  name: 'Holo Hunter',
  android: {
    ...config.android,
    // the Holo Hunter icon sits on its own navy
    adaptiveIcon: { ...config.android?.adaptiveIcon, backgroundColor: '#0A101E' },
    ...(googleServicesFile ? { googleServicesFile } : {}),
  },
  plugins: [
    ...(config.plugins ?? []),
    // card scanner: photos only, no video, no microphone, no barcodes
    ['expo-camera', {
      cameraPermission: 'Holo Hunter uses the camera to scan your cards and look up their prices.',
      microphonePermission: false,
      recordAudioAndroid: false,
      barcodeScannerEnabled: false,
    }],
    // pictures from the gallery for card recognition and price checks: the system photo picker. Its camera
    // option stays unset: `false` would block the CAMERA permission the scanner needs.
    ['expo-image-picker', {
      photosPermission: 'Holo Hunter reads the card name from the picture you choose.',
      microphonePermission: false,
    }],
    // card identification: texts and screenshots shared from other apps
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
