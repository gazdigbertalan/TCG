import { useColorScheme } from 'react-native';

const light = { bg: '#F6F7F9', card: '#FFFFFF', text: '#111418', muted: '#5F6B7A', border: '#E3E6EB', accent: '#E3350D', accentText: '#FFFFFF', good: '#0E8A4F', goodBg: '#E3F6EC', bad: '#C2410C', badBg: '#FDEDE3' };
const dark = { bg: '#0E1114', card: '#171B20', text: '#F2F4F7', muted: '#98A2B3', border: '#272D35', accent: '#FF5A36', accentText: '#FFFFFF', good: '#3DD68C', goodBg: '#10291D', bad: '#FF8A5B', badBg: '#2E1A12' };
export type Colors = typeof light;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}
