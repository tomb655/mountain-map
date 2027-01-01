// Three-day summit forecast from Open-Meteo (free, no key). Only the peak's position and height are
// sent. Fetched a moment after a peak opens (not while stepping quickly through peaks) and kept for
// 30 minutes. If the service can't be reached the section says so and links to the full forecast.
import type { Mountain } from "./types";
import { getUnits } from "./units";
import { esc } from "./util";

interface Day {
  date: string;
  code: number;
  tMax: number;
  tMin: number;
  rain: number | null; // % chance
  wind: number; // km/h
  gust: number; // km/h
  freezeM: number | null; // highest freezing level that day
}

const cache = new Map<string, { at: number; days: Day[] }>();
const TTL = 30 * 60 * 1000;

const WEATHER: [number[], string][] = [
  [[0], "Clear"],
  [[1, 2], "Partly cloudy"],
  [[3], "Cloudy"],
  [[45, 48], "Fog"],
  [[51, 53, 55, 56, 57], "Drizzle"],
  [[61, 63, 65, 66, 67, 80, 81, 82], "Rain"],
  [[71, 73, 75, 77, 85, 86], "Snow"],
  [[95, 96, 99], "Thunderstorms"],
];
const weatherName = (code: number) => WEATHER.find(([codes]) => codes.includes(code))?.[1] ?? "Mixed";

async function fetchDays(m: Mountain): Promise<Day[]> {
  const hit = cache.get(m.id);
  if (hit && Date.now() - hit.at < TTL) return hit.days;
  const q = new URLSearchParams({
    latitude: m.lat.toFixed(4),
    longitude: m.lon.toFixed(4),
    elevation: String(Math.round(m.heightM)),
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max",
    hourly: "freezing_level_height",
    timezone: "auto",
    forecast_days: "3",
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
  if (!res.ok) throw new Error(`Forecast ${res.status}`);
  const j = await res.json();
  const d = j.daily;
  const freezeByDay = new Map<string, number>();
  (j.hourly?.time ?? []).forEach((t: string, i: number) => {
    const v = j.hourly.freezing_level_height?.[i];
    if (typeof v !== "number") return;
    const day = t.slice(0, 10);
    freezeByDay.set(day, Math.max(freezeByDay.get(day) ?? -Infinity, v));
  });
  const days: Day[] = d.time.map((date: string, i: number) => ({
    date,
    code: d.weather_code[i],
    tMax: d.temperature_2m_max[i],
    tMin: d.temperature_2m_min[i],
    rain: d.precipitation_probability_max?.[i] ?? null,
    wind: d.wind_speed_10m_max[i],
    gust: d.wind_gusts_10m_max[i],
    freezeM: freezeByDay.get(date) ?? null,
  }));
  cache.set(m.id, { at: Date.now(), days });
  return days;
}

const imperial = () => getUnits() === "imperial";
const temp = (c: number) => (imperial() ? `${Math.round((c * 9) / 5 + 32)}°F` : `${Math.round(c)}°C`);
const speed = (kmh: number) => (imperial() ? `${Math.round(kmh / 1.609)} mph` : `${Math.round(kmh)} km/h`);
const level = (m: number) => (imperial() ? `${Math.round((m * 3.281) / 100) * 100} ft` : `${Math.round(m / 100) * 100} m`);

function dayName(date: string, i: number) {
  if (i === 0) return "Today";
  if (i === 1) return "Tomorrow";
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long" });
}

function render(days: Day[]): string {
  const rows = days
    .map((d, i) => {
      const warn: string[] = [];
      if ([95, 96, 99].includes(d.code)) warn.push("thunderstorms");
      if (d.gust >= 60) warn.push("strong gusts");
      return (
        `<tr><th scope="row">${dayName(d.date, i)}</th>` +
        `<td>${weatherName(d.code)}${d.rain != null ? `, ${d.rain}% chance` : ""}` +
        `${warn.length ? `<span class="fc-warn">${esc(warn.join(", "))}</span>` : ""}` +
        `<span class="fc-sub">Wind ${speed(d.wind)}, gusts ${speed(d.gust)}</span>` +
        `${d.freezeM != null ? `<span class="fc-sub">Freezing level ${level(d.freezeM)}</span>` : ""}</td>` +
        `<td>${temp(d.tMin)} to ${temp(d.tMax)}</td></tr>`
      );
    })
    .join("");
  return (
    `<table class="forecast"><caption class="sr-only">Forecast at the summit height</caption>` +
    `<thead class="sr-only"><tr><th>Day</th><th>Weather and wind</th><th>Temperature</th></tr></thead><tbody>${rows}</tbody></table>` +
    `<p class="fc-note">Computer model for the summit height, not a mountain forecast: check a mountain forecast before you go. ` +
    `Data <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0).</p>`
  );
}

/** The section's empty shell; fill it with loadForecast once the panel is showing. */
export function forecastSection(m: Mountain): string {
  return `<section class="fc" data-fc="${esc(m.id)}"><h3>Summit forecast</h3><div class="fc-body"><p class="fc-note">Loading forecast…</p></div></section>`;
}

let timer = 0;
export function loadForecast(m: Mountain, forecastLink?: string) {
  clearTimeout(timer);
  const fill = (html: string) => {
    const body = document.querySelector<HTMLElement>(`section.fc[data-fc="${CSS.escape(m.id)}"] .fc-body`);
    if (body) body.innerHTML = html;
  };
  const cached = cache.get(m.id);
  if (cached && Date.now() - cached.at < TTL) return fill(render(cached.days));
  timer = window.setTimeout(async () => {
    try {
      fill(render(await fetchDays(m)));
    } catch {
      fill(
        `<p class="fc-note">Couldn't load the forecast just now.` +
          (forecastLink ? ` <a href="${esc(forecastLink)}" target="_blank" rel="noopener">Open the mountain forecast</a>.` : "") +
          `</p>`,
      );
    }
  }, 500);
}
