import { useCallback, useEffect, useState } from 'react';
import { store } from './storage';

const KEY = 'recent.searches';
const MAX = 8;

/** Last searches, newest first, kept on the device. */
export function useRecentSearches() {
  const [items, setItems] = useState<string[]>([]);
  useEffect(() => {
    store.get(KEY).then((v) => { if (v) setItems(JSON.parse(v)); }).catch(() => {});
  }, []);
  const save = (next: string[]) => { setItems(next); store.set(KEY, JSON.stringify(next)).catch(() => {}); };
  const add = useCallback((q: string) => {
    const s = q.trim();
    if (s.length < 2) return;
    setItems((prev) => {
      const next = [s, ...prev.filter((x) => x.toLowerCase() !== s.toLowerCase())].slice(0, MAX);
      store.set(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);
  return { items, add, clear: () => save([]) };
}
