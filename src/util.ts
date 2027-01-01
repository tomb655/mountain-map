import type { Photo } from "./types";
export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Lower case, accents and punctuation removed: for matching names. */
export const normalise = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Upper end of a typical time in hours: "4.5-6" -> 6, "2 days (hut night)" -> 48, "about a week" -> 168, "" or text with no time -> null. */
export function maxHoursOf(v: string | number | null | undefined): number | null {
  if (v == null || v === "") return null;
  const s = String(v);
  const weeks = s.match(/(\d+(?:\.\d+)?)\s*weeks?/i);
  if (weeks) return Number(weeks[1]) * 7 * 24;
  if (/week/i.test(s)) return 7 * 24;
  const days = s.match(/(\d+(?:\.\d+)?)\s*days?/i);
  if (days) return Number(days[1]) * 24;
  if (/day/i.test(s)) return 24;
  const nums = s.match(/\d+(?:\.\d+)?/g);
  return nums ? Math.max(...nums.map(Number)) : null;
}

/**
 * A Commons thumbnail when the data's thumb is the full-size file. Commons only serves its standard
 * widths (e.g. 500 and 960; 640 is refused), so stick to those.
 */
export function thumbUrl(p: Photo, width: 500 | 960 = 500): string {
  const src = p.thumb || p.url;
  const m = src.match(/^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/([0-9a-f])\/([0-9a-f]{2})\/([^/?#]+)$/);
  if (!m || /\.(svg|tiff?)$/i.test(m[4])) return src;
  return `${m[1]}/thumb/${m[2]}/${m[3]}/${m[4]}/${width}px-${m[4]}`;
}

