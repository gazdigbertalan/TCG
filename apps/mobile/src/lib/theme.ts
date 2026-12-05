import { useColorScheme } from 'react-native';

const light = { bg: '#F6F7F9', card: '#FFFFFF', text: '#111418', muted: '#5F6B7A', border: '#E3E6EB', accent: '#E3350D', accentText: '#FFFFFF' };
const dark = { bg: '#0E1114', card: '#171B20', text: '#F2F4F7', muted: '#98A2B3', border: '#272D35', accent: '#FF5A36', accentText: '#FFFFFF' };
export type Colors = typeof light;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}
