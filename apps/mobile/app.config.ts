import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json stays the base (it holds the EAS project id after `eas init`); native plugins that need
 * options are added here so app.json does not have to change.
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  plugins: [
    ...(config.plugins ?? []),
    // card scanner: photos only, no video, no microphone, no barcodes
    ['expo-camera', {
      cameraPermission: 'TCG Radar uses the camera to scan your cards and look up their prices.',
      microphonePermission: false,
      recordAudioAndroid: false,
      barcodeScannerEnabled: false,
    }],
  ],
});
