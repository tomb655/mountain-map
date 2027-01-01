// "Save for offline" for a trip: fetches its peaks' data and the map around each route (or summit)
// at walking zooms, so the offline cache (public/sw.js) has them before you lose signal.
// Kept small and gentle on the free tile server: at most MAX_TILES, a few at a time.
import type { Mountain } from "./types";

const MAX_TILES = 400;
const ZOOMS = [10, 11, 12, 13, 14, 15];
const MARGIN = 0.01; // degrees around the route, about 1 km
const AT_ONCE = 3;

const tileX = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z);
const tileY = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

/** The tiles covering each peak's route (or a small square round the summit), highest zooms dropped first if over the cap. */
export function tilesFor(peaks: Mountain[], max = MAX_TILES): string[] {
  const byZoom = new Map<number, Set<string>>(ZOOMS.map((z) => [z, new Set()]));
  for (const m of peaks) {
    const pts: [number, number][] = m.route?.line?.length ? m.route.line.map(([la, lo]) => [la, lo]) : [[m.lat, m.lon]];
    const lats = pts.map((p) => p[0]);
    const lons = pts.map((p) => p[1]);
    const n = Math.max(...lats) + MARGIN;
    const s = Math.min(...lats) - MARGIN;
    const w = Math.min(...lons) - MARGIN;
    const e = Math.max(...lons) + MARGIN;
    for (const z of ZOOMS)
      for (let x = tileX(w, z); x <= tileX(e, z); x++) for (let y = tileY(n, z); y <= tileY(s, z); y++) byZoom.get(z)!.add(`${z}/${x}/${y}`);
  }
  const out: string[] = [];
  for (const z of ZOOMS) {
    const set = byZoom.get(z)!;
    if (out.length + set.size > max) break;
    out.push(...set);
  }
  return out.map((k, i) => `https://${"abc"[i % 3]}.tile.opentopomap.org/${k}.png`);
}

export interface SaveResult {
  tiles: number;
  failed: number;
  dataFiles: number;
}

/** Fetch the data files and tiles so the service worker keeps them. Throws if there's no offline cache. */
export async function saveForOffline(peaks: Mountain[], dataUrls: string[], onProgress: (done: number, total: number) => void): Promise<SaveResult> {
  if (!navigator.serviceWorker?.controller) throw new Error("no-sw");
  void navigator.storage?.persist?.().catch(() => false); // ask the browser not to clear it under pressure
  await Promise.all(dataUrls.map((u) => fetch(u).catch(() => undefined)));
  const tiles = tilesFor(peaks);
  let done = 0;
  let failed = 0;
  onProgress(0, tiles.length);
  const queue = [...tiles];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let u = queue.shift(); u; u = queue.shift()) {
        try {
          const res = await fetch(u, { mode: "cors" });
          if (!res.ok) failed++;
        } catch {
          failed++;
        }
        onProgress(++done, tiles.length);
      }
    }),
  );
  return { tiles: tiles.length - failed, failed, dataFiles: dataUrls.length };
}
