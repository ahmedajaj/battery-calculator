import { useState, useEffect } from 'react';

/** Deye station history, proxied like /latest so the token stays server-side */
const HISTORY_URL = `${import.meta.env.BASE_URL}api/deye/history`;
/** Deye refuses daily ranges longer than 31 days */
const DAYS = 30;
/** Below this the panels are idle (or switched off), not generating */
const GENERATING_W = 200;
/** Finished days never change, so their 5-min stats are kept in the browser */
const CACHE_PREFIX = 'battery-calc-solar-day-';

export interface SolarDay {
  /** YYYY-MM-DD */
  date: string;
  kwh: number;
  /** Minutes with the panels producing at least GENERATING_W (null until loaded) */
  generatingMinutes: number | null;
  /** Average output while producing, kW (null until loaded or when it never produced) */
  avgKw: number | null;
}

export interface UseSolarHistoryReturn {
  days: SolarDay[];
  loading: boolean;
  error: string | null;
}

interface DayStats { generatingMinutes: number; avgKw: number | null }

/** YYYY-MM-DD in local time */
const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function postHistory(body: object) {
  const res = await fetch(HISTORY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (json?.success === false) throw new Error(json?.msg || 'Deye error');
  return json;
}

/** Generating time and average power from one day's 5-min samples */
async function fetchDayStats(stationId: number, date: string): Promise<DayStats> {
  const json = await postHistory({ stationId, granularity: 1, startAt: date, endAt: date });
  const producing = ((json?.stationDataItems ?? []) as { generationPower: number | null }[])
    .map(i => i.generationPower)
    .filter((p): p is number => typeof p === 'number' && p >= GENERATING_W);
  return {
    generatingMinutes: producing.length * 5,
    avgKw: producing.length ? producing.reduce((a, b) => a + b, 0) / producing.length / 1000 : null,
  };
}

function readCache(date: string): DayStats | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + date);
    return raw ? JSON.parse(raw) as DayStats : null;
  } catch {
    return null;
  }
}

function writeCache(date: string, stats: DayStats) {
  try {
    localStorage.setItem(CACHE_PREFIX + date, JSON.stringify(stats));
  } catch {
    // Storage full or blocked — stats just get fetched again next time
  }
}

/** Daily solar generation for the last 30 days; only fetches once `enabled` turns on */
export function useSolarHistory(enabled: boolean): UseSolarHistoryReturn {
  const stationId = parseInt((import.meta.env.VITE_DEYE_STATION_ID as string) || '61180551', 10);
  const [days, setDays] = useState<SolarDay[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const now = new Date();
        const today = ymd(now);
        const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (DAYS - 1));
        const json = await postHistory({ stationId, granularity: 2, startAt: ymd(from), endAt: today });
        const items = (json?.stationDataItems ?? []) as { year: number; month: number; day: number; generationValue: number | null }[];
        let result: SolarDay[] = items.map(i => {
          const date = `${i.year}-${String(i.month).padStart(2, '0')}-${String(i.day).padStart(2, '0')}`;
          const kwh = i.generationValue ?? 0;
          const cached = kwh > 0 ? readCache(date) : { generatingMinutes: 0, avgKw: null };
          return { date, kwh, generatingMinutes: cached?.generatingMinutes ?? null, avgKw: cached?.avgKw ?? null };
        });
        if (cancelled) return;
        setDays(result);
        setError(null);

        // Fill in generating time / average power: days with output that aren't cached yet,
        // plus today (always fresh). A few at a time to go easy on the Deye API.
        const todo = result.filter(d => d.generatingMinutes == null).map(d => d.date);
        if (!todo.includes(today)) todo.push(today);
        for (let k = 0; k < todo.length && !cancelled; k += 3) {
          const batch = todo.slice(k, k + 3);
          const stats = await Promise.all(batch.map(d => fetchDayStats(stationId, d).catch(() => null)));
          batch.forEach((date, j) => {
            const s = stats[j];
            if (!s) return;
            if (date !== today) writeCache(date, s);
            result = result.some(d => d.date === date)
              ? result.map(d => (d.date === date ? { ...d, ...s } : d))
              : [...result, { date, kwh: 0, ...s }];
          });
          if (!cancelled) setDays(result);
        }
      } catch (e: unknown) {
        if (!cancelled) setError((e as Error).message || "Помилка з'єднання");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [enabled, stationId]);

  return { days, loading, error };
}
