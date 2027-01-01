// Writes public/data/index.json, one row per peak across all countries, for site-wide search, and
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
writeFileSync(countriesPath, JSON.stringify(countries, null, 2) + "\n");
console.log(`wrote public/data/index.json: ${rows.length} peaks in ${countries.length} countries`);
