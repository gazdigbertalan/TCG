import { useColorScheme } from 'react-native';

// Gunmetal + brass. "chrome" surfaces (headers, tab bar, card hero) stay dark in both modes.
const light = {
  bg: '#E9ECEF',
  card: '#FFFFFF',
  elevated: '#FFFFFF',
  text: '#1A2026',
  muted: '#5E6A75',
  faint: '#9AA4AE',
  border: '#D7DCE1',
  /** visible outline for buttons and chips */
  outline: '#B7C0C8',
  fill: '#DFE4E8',
  /** brass, tuned for text on light surfaces */
  accent: '#9A6210',
  accentSoft: '#F3E6CE',
  accentText: '#FFFFFF',
  /** selected chips / primary buttons */
  primary: '#2A3439',
  onPrimary: '#F2F4F5',
  brass: '#E2A541',
  onBrass: '#1E1405',
  /** grade badge on slabs */
  slab: '#2A3439',
  onSlab: '#F2F4F5',
  chrome: '#222A31',
  chromeFill: '#313B44',
  chromeBorder: '#3E4953',
  onChrome: '#F1F4F6',
  chromeMuted: '#9AA6B1',
  good: '#0E7F49',
  goodBg: '#DDF2E6',
  bad: '#B4400C',
  badBg: '#FBE7DC',
  warnBg: '#F6EBCB',
  warnText: '#5C4A00',
  shadow: '#0B0F12',
};

const dark: typeof light = {
  bg: '#0E1215',
  card: '#182026',
  elevated: '#222B32',
  text: '#EEF1F3',
  muted: '#95A1AC',
  faint: '#5D6872',
  border: '#28313A',
  outline: '#425059',
  fill: '#1F282F',
  accent: '#F0B04F',
  accentSoft: '#2F2513',
  accentText: '#1E1405',
  primary: '#F0B04F',
  onPrimary: '#1E1405',
  brass: '#F0B04F',
  onBrass: '#1E1405',
  slab: '#3A4650',
  onSlab: '#F2F4F5',
  chrome: '#1A2128',
  chromeFill: '#252F37',
  chromeBorder: '#34404A',
  onChrome: '#F1F4F6',
  chromeMuted: '#8E9AA5',
  good: '#45D492',
  goodBg: '#10291D',
  bad: '#FF8F62',
  badBg: '#2E1A12',
  warnBg: '#2B2410',
  warnText: '#F2D27A',
  shadow: '#000000',
};

export type Colors = typeof light;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;

export const type = {
  largeTitle: { fontSize: 32, fontWeight: '800' as const, letterSpacing: -0.5 },
  title: { fontSize: 22, fontWeight: '800' as const, letterSpacing: -0.3 },
  headline: { fontSize: 17, fontWeight: '700' as const },
  body: { fontSize: 15, lineHeight: 21 },
  callout: { fontSize: 14, lineHeight: 19 },
  caption: { fontSize: 12, lineHeight: 16 },
  label: { fontSize: 12, fontWeight: '700' as const, letterSpacing: 0.4, textTransform: 'uppercase' as const },
  price: { fontSize: 18, fontWeight: '800' as const, fontVariant: ['tabular-nums' as const] },
};

/** Soft card shadow (iOS) / elevation (Android). */
export const shadow = (c: Colors, level: 1 | 2 = 1) => ({
  shadowColor: c.shadow,
  shadowOpacity: level === 1 ? 0.06 : 0.14,
  shadowRadius: level === 1 ? 8 : 18,
  shadowOffset: { width: 0, height: level === 1 ? 2 : 8 },
  elevation: level === 1 ? 2 : 6,
});
