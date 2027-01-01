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
