
export interface FxSnapshot {
  /** YYYY-MM-DD of the ECB reference rates */
  date: string;
  /** 1 EUR = rates[CUR] units of CUR; EUR itself is 1 */
  rates: Record<string, number>;
}

export const ECB_DAILY_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';

export function parseEcbXml(xml: string): FxSnapshot {
  const date = xml.match(/<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]/)?.[1];
  if (!date) throw new Error('ECB XML: no date');
  const rates: Record<string, number> = { EUR: 1 };
  for (const m of xml.matchAll(/<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) rates[m[1]!] = Number(m[2]);
  if (Object.keys(rates).length < 5) throw new Error('ECB XML: too few rates');
  return { date, rates };
}

/** Official ECB euro reference rates (published ~16:00 CET on TARGET business days). */
export async function fetchEcbRates(fetchImpl: typeof fetch = fetch): Promise<FxSnapshot> {
  const res = await fetchImpl(ECB_DAILY_URL, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`ECB rates: HTTP ${res.status}`);
  return parseEcbXml(await res.text());
}
