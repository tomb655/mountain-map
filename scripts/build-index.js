// Writes public/data/index.json, one row per peak across all countries, for site-wide search, and
// public/data/index.v2.json, the same rows in a compact column form with a region lookup, and
// sets peakCount on each country in data/countries.json for the world view.
// Run after build-country.js: node scripts/build-index.js
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const countriesPath = "data/countries.json";
const countries = JSON.parse(readFileSync(countriesPath, "utf8"));
const rows = [];
for (const c of countries) {
  const file = `public/data/${c.iso}.json`;
  if (!existsSync(file)) {
    console.warn(`${c.iso}: no ${file}, skipped`);
    continue;
  }
  const peaks = JSON.parse(readFileSync(file, "utf8"));
  for (const m of peaks) {
    rows.push({ id: m.id, name: m.name, region: m.region, iso: c.iso, heightM: m.heightM, heightFt: m.heightFt, difficulty: m.difficulty ?? null, ...(m.photo ? { photo: { url: m.photo.url, thumb: m.photo.thumb } } : {}) });
  }
  c.peakCount = peaks.length;
}
writeFileSync("public/data/index.json", JSON.stringify(rows));
// index.v2.json: {"v":2,"cols":[...],"regions":[...],"rows":[[...]]}. "region" holds an index into
// regions, "thumb" the photo thumbnail URL; missing values are null.
const regions = [...new Set(rows.map((r) => r.region ?? ""))];
const regionIndex = new Map(regions.map((r, i) => [r, i]));
const v2 = {
  v: 2,
  cols: ["id", "name", "region", "iso", "heightM", "heightFt", "difficulty", "thumb"],
  regions,
  rows: rows.map((r) => [r.id, r.name, regionIndex.get(r.region ?? ""), r.iso, r.heightM ?? null, r.heightFt ?? null, r.difficulty ?? null, r.photo?.thumb ?? null]),
};
writeFileSync("public/data/index.v2.json", JSON.stringify(v2));
writeFileSync(countriesPath, JSON.stringify(countries, null, 2) + "\n");
console.log(`wrote public/data/index.json and index.v2.json: ${rows.length} peaks in ${countries.length} countries, ${regions.length} regions`);
