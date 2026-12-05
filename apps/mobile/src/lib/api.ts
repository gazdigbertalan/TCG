import { useQuery } from '@tanstack/react-query';
import { useAppAuth } from './auth';
import { API_URL } from './config';
import type { CardDetail, CardSummary } from './types';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function useApi() {
  const { getToken } = useAppAuth();
  return async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await getToken();
    const res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        accept: 'application/json',
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
    if (!res.ok) throw new ApiError(res.status, `${res.status} ${await res.text()}`);
    return res.json() as Promise<T>;
  };
}

export function useCardSearch(q: string) {
  const api = useApi();
  const query = q.trim();
  return useQuery({
    queryKey: ['cards', 'search', query],
    queryFn: () => api<{ items: CardSummary[] }>(`/v1/cards/search?limit=30&q=${encodeURIComponent(query)}`),
    enabled: query.length >= 2,
    staleTime: 5 * 60_000,
    placeholderData: (prev) => prev,
  });
}

export function useCard(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: ['cards', id],
    queryFn: () => api<CardDetail>(`/v1/cards/${id}`),
    staleTime: 10 * 60_000,
  });
}
