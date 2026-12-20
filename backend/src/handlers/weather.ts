import { distributeWithCaps } from '../engine/index.js';

export const LEH_LAT = 34.1526;
export const LEH_LON = 77.5771;

export interface LehCurrentWeather {
  temperatureC: number;
  humidityPct: number;
  windKmh: number;
  observedAt: string;
  phase: 'FREEZING' | 'ACTIVE_THAW';
  phaseLabel: string;
  elevationM: number;
  next7DaysMinC: number;
  next7DaysMaxC: number;
  freezeDaysNext7: number;
  thawDaysNext7: number;
}

export interface WeatherCurveWeek {
  weekIndex: number;
  weekNumber: number;
  startDate: string;
  endDate: string;
  avgMaxTempC: number;
  avgMeanTempC: number;
  daytimePdd: number; // sum(max(0, T_max))
  trancheLitres: number; // normalized via largest-remainder to exact budget
  sharePct: number;
}

export interface LehWeatherPayload {
  ok: true;
  location: string;
  coordinates: { lat: number; lon: number };
  year: number;
  source: 'open-meteo-live' | 'fallback-snapshot';
  sourceNote: string;
  current: LehCurrentWeather;
  curve: {
    startDate: string;
    endDate: string;
    totalBudgetLitres: number;
    totalPdd: number;
    method: string;
    disclaimer: string;
    weeks: WeatherCurveWeek[];
  };
  fetchedAt: string;
}

// Verified Open-Meteo Archive snapshot for Leh spring 2025 (used ONLY if live fetch times out)
const FALLBACK_2025_WEEKS = [
  { startDate: '2025-03-15', endDate: '2025-03-21', avgMaxTempC: -2.3, avgMeanTempC: -6.8, daytimePdd: 1.5 },
  { startDate: '2025-03-22', endDate: '2025-03-28', avgMaxTempC: 3.2, avgMeanTempC: -1.6, daytimePdd: 22.4 },
  { startDate: '2025-03-29', endDate: '2025-04-04', avgMaxTempC: 2.4, avgMeanTempC: -2.8, daytimePdd: 16.7 },
  { startDate: '2025-04-05', endDate: '2025-04-11', avgMaxTempC: 6.0, avgMeanTempC: 1.4, daytimePdd: 42.3 },
  { startDate: '2025-04-12', endDate: '2025-04-18', avgMaxTempC: 11.8, avgMeanTempC: 5.6, daytimePdd: 82.6 },
  { startDate: '2025-04-19', endDate: '2025-04-25', avgMaxTempC: 7.3, avgMeanTempC: 2.7, daytimePdd: 50.9 },
  { startDate: '2025-04-26', endDate: '2025-05-02', avgMaxTempC: 13.0, avgMeanTempC: 5.8, daytimePdd: 90.7 },
  { startDate: '2025-05-03', endDate: '2025-05-09', avgMaxTempC: 15.6, avgMeanTempC: 9.3, daytimePdd: 109.0 },
];

export function normalizePddToTranches(
  rawWeeks: Array<{
    startDate: string;
    endDate: string;
    avgMaxTempC: number;
    avgMeanTempC: number;
    daytimePdd: number;
  }>,
  totalBudgetLitres: number
): { weeks: WeatherCurveWeek[]; totalPdd: number } {
  const safeBudget = Math.max(0, Math.floor(totalBudgetLitres));
  const totalPdd = rawWeeks.reduce((s, w) => s + Math.max(0, w.daytimePdd), 0);

  const allocs = distributeWithCaps(
    safeBudget,
    rawWeeks.map((w, i) => ({
      id: String(i).padStart(2, '0'),
      cap: safeBudget,
      weight: totalPdd > 0 ? Math.max(0, w.daytimePdd) : 1,
    }))
  );

  const weeks: WeatherCurveWeek[] = rawWeeks.map((w, i) => {
    const key = String(i).padStart(2, '0');
    const trancheLitres = allocs[key] ?? 0;
    return {
      weekIndex: i,
      weekNumber: i + 1,
      startDate: w.startDate,
      endDate: w.endDate,
      avgMaxTempC: Math.round(w.avgMaxTempC * 10) / 10,
      avgMeanTempC: Math.round(w.avgMeanTempC * 10) / 10,
      daytimePdd: Math.round(w.daytimePdd * 10) / 10,
      trancheLitres,
      sharePct: safeBudget > 0 ? Math.round((trancheLitres / safeBudget) * 1000) / 10 : 0,
    };
  });

  return { weeks, totalPdd: Math.round(totalPdd * 10) / 10 };
}

function summarizeDailyArchive(
  times: string[],
  maxTemps: Array<number | null>,
  meanTemps: Array<number | null>
) {
  const rawWeeks = [];
  for (let w = 0; w < 8; w++) {
    const start = w * 7;
    const end = start + 7;
    const sliceDates = times.slice(start, end);
    const sliceMax = maxTemps.slice(start, end).map((x) => (typeof x === 'number' ? x : 0));
    const sliceMean = meanTemps.slice(start, end).map((x) => (typeof x === 'number' ? x : 0));
    if (sliceDates.length === 0) break;
    const daytimePdd = sliceMax.reduce((s, t) => s + Math.max(0, t), 0);
    const avgMaxTempC = sliceMax.reduce((s, t) => s + t, 0) / sliceMax.length;
    const avgMeanTempC = sliceMean.reduce((s, t) => s + t, 0) / sliceMean.length;
    rawWeeks.push({
      startDate: sliceDates[0]!,
      endDate: sliceDates[sliceDates.length - 1]!,
      avgMaxTempC,
      avgMeanTempC,
      daytimePdd,
    });
  }
  return rawWeeks;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { expiresAt: number; payload: LehWeatherPayload }>();

async function fetchJsonWithTimeout(url: string, timeoutMs = 5500): Promise<unknown> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(id);
  }
}

export async function getLehWeatherAndCurve(params: {
  year?: number;
  totalBudgetLitres: number;
}): Promise<LehWeatherPayload> {
  const year = params.year === 2026 || params.year === 2024 ? params.year : 2025;
  const budget = Math.max(0, Math.floor(params.totalBudgetLitres));
  const cacheKey = `${year}:${budget}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  const startDate = `${year}-03-15`;
  const endDate = `${year}-05-09`;

  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${LEH_LAT}&longitude=${LEH_LON}` +
    `&current=temperature_2m,relative_humidity_2m,wind_speed_10m` +
    `&daily=temperature_2m_max,temperature_2m_min&timezone=Asia/Kolkata&forecast_days=7`;

  const archiveUrl =
    `https://archive-api.open-meteo.com/v1/archive?latitude=${LEH_LAT}&longitude=${LEH_LON}` +
    `&start_date=${startDate}&end_date=${endDate}` +
    `&daily=temperature_2m_mean,temperature_2m_max,temperature_2m_min&timezone=Asia/Kolkata`;

  let source: 'open-meteo-live' | 'fallback-snapshot' = 'open-meteo-live';
  let current: LehCurrentWeather;
  let rawWeeks;

  try {
    const [forecastJson, archiveJson] = await Promise.all([
      fetchJsonWithTimeout(forecastUrl) as Promise<{
        elevation?: number;
        current?: {
          temperature_2m?: number;
          relative_humidity_2m?: number;
          wind_speed_10m?: number;
          time?: string;
        };
        daily?: {
          temperature_2m_max?: number[];
          temperature_2m_min?: number[];
        };
      }>,
      fetchJsonWithTimeout(archiveUrl) as Promise<{
        daily?: {
          time?: string[];
          temperature_2m_max?: Array<number | null>;
          temperature_2m_mean?: Array<number | null>;
        };
      }>,
    ]);

    const temp = forecastJson.current?.temperature_2m ?? -5.6;
    const mins = forecastJson.daily?.temperature_2m_min ?? [-12];
    const maxs = forecastJson.daily?.temperature_2m_max ?? [0];
    const freezeDaysNext7 = maxs.filter((t) => t <= 0).length;
    const thawDaysNext7 = maxs.filter((t) => t > 0).length;

    current = {
      temperatureC: Math.round(temp * 10) / 10,
      humidityPct: Math.round(forecastJson.current?.relative_humidity_2m ?? 54),
      windKmh: Math.round((forecastJson.current?.wind_speed_10m ?? 8) * 10) / 10,
      observedAt: forecastJson.current?.time ?? new Date().toISOString(),
      phase: temp <= 0 ? 'FREEZING' : 'ACTIVE_THAW',
      phaseLabel:
        temp <= 0
          ? 'Freezing — Ice Stupa build window'
          : 'Above 0°C — Active thaw window',
      elevationM: Math.round(forecastJson.elevation ?? 3414),
      next7DaysMinC: Math.round(Math.min(...mins) * 10) / 10,
      next7DaysMaxC: Math.round(Math.max(...maxs) * 10) / 10,
      freezeDaysNext7,
      thawDaysNext7,
    };

    const times = archiveJson.daily?.time ?? [];
    const archiveMax = archiveJson.daily?.temperature_2m_max ?? [];
    const archiveMean = archiveJson.daily?.temperature_2m_mean ?? [];
    rawWeeks =
      times.length >= 56
        ? summarizeDailyArchive(times, archiveMax, archiveMean)
        : FALLBACK_2025_WEEKS;
    if (times.length < 56) source = 'fallback-snapshot';
  } catch {
    source = 'fallback-snapshot';
    current = {
      temperatureC: -5.6,
      humidityPct: 54,
      windKmh: 8.0,
      observedAt: new Date().toISOString(),
      phase: 'FREEZING',
      phaseLabel: 'Freezing — Ice Stupa build window (cached snapshot)',
      elevationM: 3414,
      next7DaysMinC: -12.0,
      next7DaysMaxC: -1.0,
      freezeDaysNext7: 7,
      thawDaysNext7: 0,
    };
    rawWeeks = FALLBACK_2025_WEEKS;
  }

  const { weeks, totalPdd } = normalizePddToTranches(rawWeeks, budget);
  const payload: LehWeatherPayload = {
    ok: true,
    location: 'Leh, Ladakh, India',
    coordinates: { lat: LEH_LAT, lon: LEH_LON },
    year,
    source,
    sourceNote:
      source === 'open-meteo-live'
        ? `Live Open-Meteo weather + ${year} spring archive (fetched by AWS Lambda)`
        : 'Using verified cached Open-Meteo snapshot (live upstream temporarily unreachable).',
    current,
    curve: {
      startDate: rawWeeks[0]?.startDate ?? startDate,
      endDate: rawWeeks[rawWeeks.length - 1]?.endDate ?? endDate,
      totalBudgetLitres: budget,
      totalPdd,
      method: 'Daytime Positive Degree-Days: weekly share ∝ Σ max(0, T_max °C), largest-remainder rounded to exact budget.',
      disclaimer:
        'Weather-shaped illustrative release curve from real Leh temperatures (Open-Meteo) — NOT a guaranteed melt forecast or Ice Stupa flow-sensor feed.',
      weeks,
    },
    fetchedAt: new Date().toISOString(),
  };

  cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload });
  return payload;
}
