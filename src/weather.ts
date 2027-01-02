// "Good weather on …" filter. Asks Open-Meteo (free, no key) for the daily summit forecast, one point
// per 0.2° square of peaks (about 20 km: the weather models are coarser than that, and it keeps a big
// country to a few requests), at the median summit height in that square. Only positions and heights
// are sent. Kept for an hour.
import type { Mountain } from "./types";

export type WeatherDay = "today" | "tomorrow" | "sat" | "sun";
export const WEATHER_DAYS: WeatherDay[] = ["today", "tomorrow", "sat", "sun"];

/** What counts as good: no rain, snow, fog or storms forecast, a low chance of any, and gusts you can stand up in. */
export const GOOD = { maxRainChance: 30, maxGustKmh: 50 };

interface Daily {
  code: number;
  rain: number | null;
  gust: number;
}
interface Cell {
  at: number;
  days: Map<string, Daily>; // by YYYY-MM-DD
}

const CELL = 0.2;
const TTL = 60 * 60 * 1000;
const cells = new Map<string, Cell>();
const cellOf = (m: { lat: number; lon: number }) => `${Math.floor(m.lat / CELL)},${Math.floor(m.lon / CELL)}`;

try {
  const saved = JSON.parse(sessionStorage.getItem("mountain-map-weather-v1") ?? "{}") as Record<string, { at: number; days: [string, Daily][] }>;
  for (const [k, v] of Object.entries(saved)) if (Date.now() - v.at < TTL) cells.set(k, { at: v.at, days: new Map(v.days) });
} catch {
  /* nothing saved */
}
function persist() {
  try {
    const out: Record<string, { at: number; days: [string, Daily][] }> = {};
    for (const [k, v] of cells) if (Date.now() - v.at < TTL) out[k] = { at: v.at, days: [...v.days] };
    sessionStorage.setItem("mountain-map-weather-v1", JSON.stringify(out));
  } catch {
    /* full or blocked */
  }
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The date a choice means today, in local time: the coming Saturday or Sunday, or today's. */
export function dateOf(day: WeatherDay, now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  if (day === "tomorrow") d.setDate(d.getDate() + 1);
  else if (day === "sat") d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
  else if (day === "sun") d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  return iso(d);
}

/** The choices to offer, without repeats (on a Friday, "tomorrow" is Saturday). */
export function weatherChoices(now = new Date()): { day: WeatherDay; label: string }[] {
  const seen = new Set<string>();
  const out: { day: WeatherDay; label: string }[] = [];
  for (const day of WEATHER_DAYS) {
    const date = dateOf(day, now);
    if (seen.has(date)) continue;
    seen.add(date);
    const when = new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
    out.push({ day, label: day === "today" ? `Good today (${when})` : day === "tomorrow" ? `Good tomorrow (${when})` : `Good on ${when}` });
  }
  return out;
}

const goodDay = (d: Daily) => d.code <= 3 && (d.rain == null || d.rain <= GOOD.maxRainChance) && d.gust <= GOOD.maxGustKmh;

/** true or false once the forecast for the peak's square is in; undefined while it isn't. */
export function weatherGood(m: Mountain, date: string): boolean | undefined {
  const c = cells.get(cellOf(m));
  const d = c?.days.get(date);
  return d ? goodDay(d) : undefined;
}

/** The best day for a peak in the forecast from today on: a good day if there is one (the calmest, driest
 * of them), else the least bad. undefined until the forecast for its square is in. */
export function bestDay(m: Mountain, now = new Date()): { date: string; good: boolean } | undefined {
  const c = cells.get(cellOf(m));
  if (!c) return undefined;
  const today = iso(now);
  const score = (d: Daily) => (goodDay(d) ? 0 : 1000) + (d.code > 3 ? d.code : 0) + (d.rain ?? 0) + d.gust / 2;
  let best: { date: string; d: Daily } | undefined;
  for (const [date, d] of [...c.days].sort(([a], [b]) => a.localeCompare(b))) {
    if (date < today) continue;
    if (!best || score(d) < score(best.d)) best = { date, d };
  }
  return best && { date: best.date, good: goodDay(best.d) };
}

/** Fetch whatever squares of these peaks aren't known yet. Rejects if the forecast can't be reached. */
export function loadWeather(peaks: Mountain[]): Promise<void> {
  const groups = new Map<string, Mountain[]>();
  for (const m of peaks) {
    const k = cellOf(m);
    const c = cells.get(k);
    if (c && Date.now() - c.at < TTL) continue;
    const g = groups.get(k);
    if (g) g.push(m);
    else groups.set(k, [m]);
  }
  if (!groups.size) return Promise.resolve();
  return (async () => {
    const keys = [...groups.keys()];
    for (let i = 0; i < keys.length; i += 50) {
      const batch = keys.slice(i, i + 50);
      const pts = batch.map((k) => {
        const g = groups.get(k)!;
        const hs = g.map((m) => m.heightM).sort((a, b) => a - b);
        return {
          lat: g.reduce((s, m) => s + m.lat, 0) / g.length,
          lon: g.reduce((s, m) => s + m.lon, 0) / g.length,
          ele: hs[Math.floor(hs.length / 2)],
        };
      });
      const q = new URLSearchParams({
        latitude: pts.map((p) => p.lat.toFixed(3)).join(","),
        longitude: pts.map((p) => p.lon.toFixed(3)).join(","),
        elevation: pts.map((p) => Math.round(p.ele)).join(","),
        daily: "weather_code,precipitation_probability_max,wind_gusts_10m_max",
        timezone: "auto",
        forecast_days: "8",
      });
      const res = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
      if (!res.ok) throw new Error(`Forecast ${res.status}`);
      const json = await res.json();
      const list = Array.isArray(json) ? json : [json];
      batch.forEach((k, j) => {
        const d = list[j]?.daily;
        if (!d?.time) return;
        const days = new Map<string, Daily>();
        d.time.forEach((t: string, n: number) =>
          days.set(t, { code: d.weather_code[n], rain: d.precipitation_probability_max?.[n] ?? null, gust: d.wind_gusts_10m_max[n] }),
        );
        cells.set(k, { at: Date.now(), days });
      });
    }
    persist();
  })();
}
