// Splits a large country file for faster first loads. For each country with "split": true in
// data/countries.json (or the ISO codes given as arguments) it writes:
//   public/data/<ISO>.lite.json       one small row per peak, with "detail": its chunk number
//   public/data/<ISO>.details-<n>.json {"<id>": full record} for the peaks in chunk n
// <ISO>.json is left as it is. Neighbouring peaks share a chunk (Z-order on a lat/lon grid), so
// opening one area of the map fetches few chunks.
// Run after build-country.js: node scripts/split-country.js [ISO...]
import { readFileSync, writeFileSync, readdirSync, unlinkSync } from "node:fs";

const CHUNK = 200;
const countries = JSON.parse(readFileSync("data/countries.json", "utf8"));
const wanted = process.argv.slice(2).map((s) => s.toUpperCase());
const isos = wanted.length ? wanted : countries.filter((c) => c.split).map((c) => c.iso);

// Interleave the bits of two 16-bit grid coordinates (Morton / Z-order).
const spread = (v) => {
  let x = v & 0xffff;
  x = (x | (x << 8)) & 0x00ff00ff;
  x = (x | (x << 4)) & 0x0f0f0f0f;
  x = (x | (x << 2)) & 0x33333333;
  x = (x | (x << 1)) & 0x55555555;
  return x >>> 0;
};
const zorder = (lat, lon) => spread(Math.round(((lon + 180) / 360) * 0xffff)) * 2 + spread(Math.round(((lat + 90) / 180) * 0xffff));

for (const iso of isos) {
  const peaks = JSON.parse(readFileSync(`public/data/${iso}.json`, "utf8"));
  const order = [...peaks].sort((a, b) => zorder(a.lat, a.lon) - zorder(b.lat, b.lon));
  const chunks = [];
  order.forEach((m, i) => {
    const n = Math.floor(i / CHUNK);
    (chunks[n] ??= {})[m.id] = m;
  });
  const chunkOf = new Map();
  chunks.forEach((c, n) => Object.keys(c).forEach((id) => chunkOf.set(id, n)));
  // Keep the lite rows in the same order as <ISO>.json.
  const lite = peaks.map((m) => ({
    id: m.id,
    name: m.name,
    heightM: m.heightM,
    heightFt: m.heightFt,
    prominenceM: m.prominenceM,
    lat: m.lat,
    lon: m.lon,
    region: m.region,
    difficulty: m.difficulty,
    bestMonths: m.bestMonths,
    contentSource: m.contentSource,
    gearNeeded: m.gearNeeded,
    normalRoute: { typicalHours: m.normalRoute?.typicalHours ?? "", ascentM: m.normalRoute?.ascentM ?? null, distanceKm: m.normalRoute?.distanceKm ?? null },
    ...(m.photo ? { photo: { url: m.photo.url, thumb: m.photo.thumb } } : {}), // credit stays in the details record
    ...(m.checkedOn ? { checkedOn: m.checkedOn } : {}),
    detail: chunkOf.get(m.id),
  }));
  // Remove chunks left over from an earlier, larger split.
  for (const f of readdirSync("public/data")) if (f.startsWith(`${iso}.details-`)) unlinkSync(`public/data/${f}`);
  writeFileSync(`public/data/${iso}.lite.json`, JSON.stringify(lite));
  chunks.forEach((c, n) => writeFileSync(`public/data/${iso}.details-${n}.json`, JSON.stringify(c)));
  console.log(`${iso}: ${peaks.length} peaks -> ${iso}.lite.json + ${chunks.length} detail chunks`);
}
