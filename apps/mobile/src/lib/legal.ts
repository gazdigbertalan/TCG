import * as WebBrowser from 'expo-web-browser';
import { API_URL } from './config';

/** The public privacy notice and terms (served by the API), in Hungarian for Hungarian users, else English. */
export function openLegal(kind: 'privacy' | 'terms', lang: string): void {
  void WebBrowser.openBrowserAsync(`${API_URL}/${kind}?lang=${lang === 'hu' ? 'hu' : 'en'}`);
}
