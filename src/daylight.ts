// Sunrise and sunset for a peak, worked out here (the standard sunrise equation, good to a minute or
// two), and a "start by" time: sunset, less the route's longest typical time, less an hour to spare.
import type { Mountain } from "./types";
import { maxHoursOf } from "./util";

const RAD = Math.PI / 180;
const DAY = 86_400_000;

export type Sun = { rise: Date; set: Date } | { polar: "day" | "night" };

/** Sunrise and sunset on the given day at a place (sea-level horizon). */
export function sunTimes(lat: number, lon: number, date = new Date()): Sun {
  const noon = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12);
  const n = Math.round(noon / DAY + 2440587.5 - 2451545.0);
  const jStar = n - lon / 360;
  const M = (357.5291 + 0.98560028 * jStar) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const transit = 2451545 + jStar + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);
  const sinDec = Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD);
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosW = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sinDec) / (Math.cos(lat * RAD) * cosDec);
  if (cosW < -1) return { polar: "day" };
  if (cosW > 1) return { polar: "night" };
  const w = Math.acos(cosW) / RAD / 360;
  const toDate = (j: number) => new Date((j - 2440587.5) * DAY);
  return { rise: toDate(transit - w), set: toDate(transit + w) };
}

/** The peak's time zone: one per country, except Spain's and Portugal's Atlantic islands. */
const ZONES: Record<string, string> = {
  GB: "Europe/London", IE: "Europe/Dublin", PT: "Europe/Lisbon", IS: "Atlantic/Reykjavik", MA: "Africa/Casablanca",
  ES: "Europe/Madrid", AD: "Europe/Andorra", FR: "Europe/Paris", CH: "Europe/Zurich", LI: "Europe/Vaduz", AT: "Europe/Vienna",
  DE: "Europe/Berlin", IT: "Europe/Rome", SI: "Europe/Ljubljana", HR: "Europe/Zagreb", BA: "Europe/Sarajevo", ME: "Europe/Podgorica",
  RS: "Europe/Belgrade", XK: "Europe/Belgrade", AL: "Europe/Tirane", MK: "Europe/Skopje", CZ: "Europe/Prague", SK: "Europe/Bratislava",
  PL: "Europe/Warsaw", NO: "Europe/Oslo", SE: "Europe/Stockholm", BG: "Europe/Sofia", GR: "Europe/Athens", RO: "Europe/Bucharest",
  UA: "Europe/Kyiv", TR: "Europe/Istanbul", RU: "Europe/Moscow", GE: "Asia/Tbilisi", AM: "Asia/Yerevan", AZ: "Asia/Baku",
  IR: "Asia/Tehran", PK: "Asia/Karachi", NP: "Asia/Kathmandu", KG: "Asia/Bishkek", TJ: "Asia/Dushanbe", KE: "Africa/Nairobi",
  TZ: "Africa/Dar_es_Salaam", PE: "America/Lima", BO: "America/La_Paz", EC: "America/Guayaquil", CL: "America/Santiago",
  AR: "America/Argentina/Mendoza", NZ: "Pacific/Auckland", CO: "America/Bogota", UG: "Africa/Kampala", MX: "America/Mexico_City",
};
export function zoneFor(m: Pick<Mountain, "id" | "lon">): string | undefined {
  const iso = m.id.split("-")[0];
  if (iso === "ES" && m.lon < -12) return "Atlantic/Canary";
  if (iso === "PT" && m.lon < -20) return "Atlantic/Azores";
  if (iso === "PT" && m.lon < -14) return "Atlantic/Madeira";
  return ZONES[iso];
}

export const clock = (d: Date, zone?: string) => {
  try {
    return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: zone });
  } catch {
    return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  }
};

/** The "Start by" line for today, or null for multi-day routes and routes with no time. */
export function startByText(m: Mountain, date = new Date()): string | null {
  const hours = maxHoursOf(m.normalRoute?.typicalHours);
  if (hours == null || hours >= 24) return null;
  const sun = sunTimes(m.lat, m.lon, date);
  if ("polar" in sun) return sun.polar === "day" ? "Any time: the sun doesn't set today" : null;
  const zone = zoneFor(m);
  const start = new Date(sun.set.getTime() - (hours + 1) * 3_600_000);
  if (start.getTime() < sun.rise.getTime()) return `Before sunrise (${clock(sun.rise, zone)}): the route is longer than today's daylight`;
  return `${clock(start, zone)} to be down an hour before sunset (${clock(sun.set, zone)})`;
}
