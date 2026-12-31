// Copernicus DEM tiles (GLO-30 at 30 m, or GLO-90 at 90 m) from the free AWS Open Data buckets
// (no account or key needed).
// Tiles are 1x1 degree GeoTIFFs; they are cached in data/cache/dem/ so each is downloaded once.
// Licence: Copernicus DEM, © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018,
// provided under COPERNICUS by the European Union and ESA; free to use with attribution.
import fs from "node:fs";
import path from "node:path";
import { fromArrayBuffer } from "geotiff";
import { p } from "./paths.js";

const BUCKETS = { 30: "https://copernicus-dem-30m.s3.amazonaws.com", 90: "https://copernicus-dem-90m.s3.amazonaws.com" };
const CACHE = p("data/cache/dem");

function tileName(lat, lon, res) {
  const ns = lat >= 0 ? "N" : "S";
  const ew = lon >= 0 ? "E" : "W";
  const la = String(Math.abs(lat)).padStart(2, "0");
  const lo = String(Math.abs(lon)).padStart(3, "0");
  return `Copernicus_DSM_COG_${res === 30 ? 10 : 30}_${ns}${la}_00_${ew}${lo}_00_DEM`;
}

async function loadTile(lat, lon, res) {
  const name = tileName(lat, lon, res);
  const file = path.join(CACHE, `${name}.tif`);
  const missing = path.join(CACHE, `${name}.missing`);
  if (fs.existsSync(missing)) return null;
  if (!fs.existsSync(file)) {
    fs.mkdirSync(CACHE, { recursive: true });
    const resp = await fetch(`${BUCKETS[res]}/${name}/${name}.tif`);
    if (resp.status === 404 || resp.status === 403) {
      // Open sea: the bucket has no tile. Remember that so we don't ask again.
      fs.writeFileSync(missing, "");
      return null;
    }
    if (!resp.ok) throw new Error(`DEM tile ${name}: HTTP ${resp.status}`);
    fs.writeFileSync(file, Buffer.from(await resp.arrayBuffer()));
    process.stdout.write(".");
  }
  const buf = fs.readFileSync(file);
  const tiff = await fromArrayBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const img = await tiff.getImage();
  const [w, h] = [img.getWidth(), img.getHeight()];
  const [x0, , , y1] = img.getBoundingBox(); // west, south, east, north
  const [rx, ry] = img.getResolution(); // ry is negative
  const data = (await img.readRasters({ interleave: true }));
  return { w, h, west: x0, north: y1, rx, ry: Math.abs(ry), data };
}

/**
 * Builds an elevation grid covering a bounding box, mosaicking 1-degree tiles.
 * `res` is 30 (GLO-30, default) or 90 (GLO-90, faster). Sea and missing tiles are 0 m. Returns { width, height, west, north, dLon, dLat, elev: Float32Array }.
 */
export async function demGrid({ west, south, east, north }, res = 30) {
  if (!BUCKETS[res]) throw new Error(`DEM resolution must be 30 or 90, not ${res}`);
  const perDeg = res === 30 ? 3600 : 1200; // 1 or 3 arc-seconds
  const dLat = 1 / perDeg;
  // Copernicus tiles keep 3" in latitude but widen the longitude step towards the poles.
  const midLat = Math.abs((south + north) / 2);
  const lonFactor = midLat < 50 ? 1 : midLat < 60 ? 1.5 : midLat < 70 ? 2 : midLat < 80 ? 3 : midLat < 85 ? 6 : 12;
  const dLon = lonFactor / perDeg;
  const width = Math.ceil((east - west) / dLon);
  const height = Math.ceil((north - south) / dLat);
  const elev = new Float32Array(width * height);
  process.stdout.write(`  DEM grid ${width}x${height} (${((width * height) / 1e6).toFixed(1)}M cells), tiles `);
  for (let la = Math.floor(south); la < Math.ceil(north); la++) {
    for (let lo = Math.floor(west); lo < Math.ceil(east); lo++) {
      const t = await loadTile(la, lo, res);
      if (!t) continue;
      // Copy the part of this tile that falls inside the grid (nearest neighbour).
      const r0 = Math.max(0, Math.floor((north - (la + 1)) / dLat));
      const r1 = Math.min(height, Math.ceil((north - la) / dLat));
      const c0 = Math.max(0, Math.floor((lo - west) / dLon));
      const c1 = Math.min(width, Math.ceil((lo + 1 - west) / dLon));
      for (let r = r0; r < r1; r++) {
        const lat = north - (r + 0.5) * dLat;
        const tr = Math.floor((t.north - lat) / t.ry);
        if (tr < 0 || tr >= t.h) continue;
        for (let c = c0; c < c1; c++) {
          const lon = west + (c + 0.5) * dLon;
          const tc = Math.floor((lon - t.west) / t.rx);
          if (tc < 0 || tc >= t.w) continue;
          const v = t.data[tr * t.w + tc];
          elev[r * width + c] = v > -500 ? v : 0;
        }
      }
    }
  }
  process.stdout.write("\n");
  return { width, height, west, north, dLon, dLat, elev };
}

/**
 * Returns an async function (lat, lon) => elevation in metres, bilinearly interpolated from the
 * Copernicus DEM. Tiles are loaded (and downloaded once) on demand and kept in memory.
 * Sea or missing tiles give 0.
 */
export function demSampler(res = 90) {
  const tiles = new Map();
  const get = async (la, lo) => {
    const key = `${la},${lo}`;
    if (!tiles.has(key)) tiles.set(key, loadTile(la, lo, res));
    return tiles.get(key);
  };
  const at = (t, r, c) => {
    r = Math.min(Math.max(r, 0), t.h - 1);
    c = Math.min(Math.max(c, 0), t.w - 1);
    const v = t.data[r * t.w + c];
    return v > -500 ? v : 0;
  };
  return async (lat, lon) => {
    const t = await get(Math.floor(lat), Math.floor(lon));
    if (!t) return 0;
    const fr = (t.north - lat) / t.ry - 0.5;
    const fc = (lon - t.west) / t.rx - 0.5;
    const r = Math.floor(fr), c = Math.floor(fc);
    const dr = fr - r, dc = fc - c;
    return (
      at(t, r, c) * (1 - dr) * (1 - dc) + at(t, r, c + 1) * (1 - dr) * dc +
      at(t, r + 1, c) * dr * (1 - dc) + at(t, r + 1, c + 1) * dr * dc
    );
  };
}
