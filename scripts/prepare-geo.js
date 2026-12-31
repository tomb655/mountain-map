// Reduces the Natural Earth 1:50m admin-0 countries GeoJSON to the fields the site needs.
// Input:  data/geo/ne_50m_admin_0_countries.geojson (download with `npm run geo:download`)
// Output: public/geo/countries.geojson
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "data/geo/ne_50m_admin_0_countries.geojson");
const out = path.join(root, "public/geo/countries.geojson");

const round = (c) => (typeof c[0] === "number" ? [Math.round(c[0] * 1e4) / 1e4, Math.round(c[1] * 1e4) / 1e4] : c.map(round));

const raw = JSON.parse(fs.readFileSync(src, "utf8"));
const features = raw.features.map((f) => {
  const p = f.properties;
  // ISO_A2 is "-99" for a few countries (France, Norway...); ISO_A2_EH fills those in.
  let iso = p.ISO_A2_EH && p.ISO_A2_EH !== "-99" ? p.ISO_A2_EH : p.ISO_A2;
  if (!iso || iso === "-99") iso = p.ADM0_A3;
  return {
    type: "Feature",
    properties: { iso, name: p.NAME },
    geometry: { type: f.geometry.type, coordinates: round(f.geometry.coordinates) },
  };
});
fs.writeFileSync(out, JSON.stringify({ type: "FeatureCollection", features }));
console.log(`Wrote ${features.length} countries to ${path.relative(root, out)} (${(fs.statSync(out).size / 1e6).toFixed(2)} MB)`);
