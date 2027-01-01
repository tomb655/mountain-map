// Metric or imperial display, remembered between visits. Heights in the data are metres (with feet
// alongside); route distances are km.
export type Units = "metric" | "imperial";
const KEY = "mountain-map-units-v1";

let units: Units = "metric";
try {
  if (localStorage.getItem(KEY) === "imperial") units = "imperial";
} catch {
  /* ignore */
}

export const getUnits = () => units;

export function setUnits(u: Units) {
  if (u === units) return;
  units = u;
  try {
    localStorage.setItem(KEY, u);
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event("unitschange"));
}

const n = (x: number, digits = 0) => x.toLocaleString("en-GB", { maximumFractionDigits: digits });
const toFt = (m: number) => Math.round(m / 0.3048);

/** "4,634 m" or "15,203 ft". */
export function height(m: number, ft?: number): string {
  return units === "metric" ? `${n(m)} m` : `${n(ft ?? toFt(m))} ft`;
}

/** Main unit first, the other in brackets: "4,634 m (15,203 ft)". */
export function heightBoth(m: number, ft?: number): string {
  const f = `${n(ft ?? toFt(m))} ft`;
  return units === "metric" ? `${n(m)} m (${f})` : `${f} (${n(m)} m)`;
}

export function distance(km: number): string {
  return units === "metric" ? `${n(km, 1)} km` : `${n(km / 1.609344, 1)} mi`;
}

/** Ascent or prominence in metres. */
export function climb(m: number): string {
  return units === "metric" ? `${n(m)} m` : `${n(toFt(m))} ft`;
}
