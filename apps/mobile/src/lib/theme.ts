import { useColorScheme } from 'react-native';

const light = {
  bg: '#F2F3F7',
  card: '#FFFFFF',
  elevated: '#FFFFFF',
  text: '#0F1216',
  muted: '#6B7480',
  faint: '#A3AAB4',
  border: '#E4E6EB',
  fill: '#E9EBF0',
  accent: '#E3350D',
  accentSoft: '#FDE8E2',
  accentText: '#FFFFFF',
  good: '#0E8A4F',
  goodBg: '#E3F6EC',
  bad: '#C2410C',
  badBg: '#FDEDE3',
  warnBg: '#FFF4CC',
  warnText: '#5C4A00',
  shadow: '#0F1216',
};

const dark: typeof light = {
  bg: '#0B0D10',
  card: '#16191E',
  elevated: '#1E2228',
  text: '#F3F5F8',
  muted: '#9AA3AF',
  faint: '#5D6570',
  border: '#262B32',
  fill: '#22262D',
  accent: '#FF5A36',
  accentSoft: '#3A1A12',
  accentText: '#FFFFFF',
  good: '#3DD68C',
  goodBg: '#0F2A1D',
  bad: '#FF8A5B',
  badBg: '#2E1A12',
  warnBg: '#2E2608',
  warnText: '#F5D565',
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
