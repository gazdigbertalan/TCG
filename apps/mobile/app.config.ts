import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json stays the base (it holds the EAS project id after `eas init`); native plugins that need
 * options are added here so app.json does not have to change.
 */
// Firebase (Android push): EAS builds get google-services.json from the GOOGLE_SERVICES_JSON file variable
// set on expo.dev; a local copy next to this file works too. Without it the app builds, just without push.
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? ((require('fs') as { existsSync(p: string): boolean }).existsSync('./google-services.json') ? './google-services.json' : undefined);

// Over-the-air updates (expo-updates): JS-only changes reach installed apps without a new build. The EAS
// project id comes from app.json (`eas init`), the EAS_PROJECT_ID variable, or the EAS build itself.
const projectIdOf = (config: Partial<ExpoConfig>) => (config.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId
  ?? process.env.EAS_PROJECT_ID ?? process.env.EAS_BUILD_PROJECT_ID ?? EAS_PROJECT_ID;
/** The Holo Hunter project on expo.dev (not a secret: it is in every app bundle). */
const EAS_PROJECT_ID = 'ee841268-8834-4406-a4d9-ed91288147ca';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  ...(projectIdOf(config) ? {
    extra: { ...config.extra, eas: { ...(config.extra as { eas?: object } | undefined)?.eas, projectId: projectIdOf(config) } },
    updates: { url: `https://u.expo.dev/${projectIdOf(config)}`, checkAutomatically: 'ON_LOAD' as const, fallbackToCacheTimeout: 0 },
  } : {}),
  // an update only reaches builds of the same app version (app.json "version"). Raise the version whenever a native
  // package or permission changes, so frissites.bat never sends new JS to an older native build. (The fingerprint
  // policy cannot be used: the Firebase file exists only on EAS, so its fingerprint never matches the local one.)
  runtimeVersion: { policy: 'appVersion' },
  // the public name ('TCG Radar' is another company's app). The package id is eu.holohunter.app (app.json), set
  // before the first Google Play upload, after which it can never change; slug and scheme stay, so the EAS project
  // and sign-in redirects keep working. Firebase needs a google-services.json for eu.holohunter.app.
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
