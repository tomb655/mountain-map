// Makes the browser's copy of the country outlines: public/geo/countries.web.geojson, from
// public/geo/countries.geojson (which the data build also uses, so it's left as it is).
// Countries with mountain data keep their borders to about 1 km (you zoom into them); the grey ones
// are drawn only at world scale, so about 10 km is plenty. Coordinates are rounded to 3 decimals.
// This matters because the world map can't draw until the file has loaded. Run after the outlines
// or the list of countries change:  node deploy/simplify-geo.mjs
import fs from "node:fs";

const FINE = 0.01;
const COARSE = 0.1;
const withData = new Set(JSON.parse(fs.readFileSync(new URL("../data/countries.json", import.meta.url), "utf8")).map((c) => c.iso));
let TOL = FINE;
const src = new URL("../public/geo/countries.geojson", import.meta.url);
const out = new URL("../public/geo/countries.web.geojson", import.meta.url);
const geo = JSON.parse(fs.readFileSync(src, "utf8"));

function perpDist([x, y], [x1, y1], [x2, y2]) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = dx * dx + dy * dy;
  if (!len) return Math.hypot(x - x1, y - y1);
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}
function simplify(pts) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0;
    let idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = perpDist(pts[i], pts[a], pts[b]);
      if (d > max) [max, idx] = [d, i];
    }
    if (max > TOL && idx > 0) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
const r = (v) => Math.round(v * 1000) / 1000;
function ring(pts) {
  const s = simplify(pts).map(([x, y]) => [r(x), r(y)]);
  const dedup = s.filter((p, i) => i === 0 || p[0] !== s[i - 1][0] || p[1] !== s[i - 1][1]);
  return dedup.length >= 4 ? dedup : null; // a ring needs 4 points (first = last); tiny islands drop out
}
const polygon = (rings) => {
  const kept = rings.map(ring);
  return kept[0] ? kept.filter(Boolean) : null;
};
let before = 0;
let after = 0;
for (const f of geo.features) {
  const g = f.geometry;
  TOL = withData.has(f.properties?.iso) ? FINE : COARSE;
  const count = (c) => (typeof c[0] === "number" ? 1 : c.reduce((s, x) => s + count(x), 0));
  before += count(g.coordinates);
  if (g.type === "Polygon") g.coordinates = polygon(g.coordinates) ?? g.coordinates.map((rg) => rg.map(([x, y]) => [r(x), r(y)]));
  else if (g.type === "MultiPolygon") {
    const polys = g.coordinates.map(polygon).filter(Boolean);
    // Keep at least the largest piece of a country made only of tiny islands.
    g.coordinates = polys.length ? polys : [g.coordinates.sort((a, b) => b[0].length - a[0].length)[0].map((rg) => rg.map(([x, y]) => [r(x), r(y)]))];
  }
  after += count(g.coordinates);
}
fs.writeFileSync(out, JSON.stringify(geo));
console.log(`${before} points -> ${after}; ${fs.statSync(src).size} -> ${fs.statSync(out).size} bytes`);
