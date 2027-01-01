// Matches a country's mountains to summits on Camptocamp.org (collaborative mountain route
// database, content CC BY-SA) and stores the routes each summit lists: their names, activities,
// hiking (T1-T6) and alpine grades, and height gain. Facts and links only: no text is copied.
//   Output: data/links/<ISO>.camptocamp.json   Cache: data/cache/c2c/<ISO>/
//   Usage: node scripts/fetch-camptocamp.js <ISO> [--refresh]
// The API is free and keyless; requests are paced at about one per second.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const iso = process.argv[2];
const refresh = process.argv.includes("--refresh");
if (!iso) {
  console.error("Usage: node scripts/fetch-camptocamp.js <ISO>");
  process.exit(1);
}
const API = "https://api.camptocamp.org";
const CACHE = path.join(ROOT, "data/cache/c2c", iso);
fs.mkdirSync(CACHE, { recursive: true });
const mountains = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data", `${iso}.json`), "utf8"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
async function get(url, cacheName) {
  const file = path.join(CACHE, cacheName);
  if (!refresh && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  for (let attempt = 0; attempt < 6; attempt++) {
    await sleep(Math.max(0, last + 1000 - Date.now()));
    last = Date.now();
    try {
      const r = await fetch(url, { headers: { "User-Agent": "mountain-map-data-script/0.1 (hobby project)" }, signal: AbortSignal.timeout(60000) });
      if (r.ok) {
        const data = await r.json();
        fs.writeFileSync(file, JSON.stringify(data));
        return data;
      }
      process.stdout.write(`(${r.status})`);
    } catch (e) {
      process.stdout.write(`(${e.code ?? e.message})`);
    }
    await sleep(5000 * 2 ** attempt);
  }
  throw new Error(`Camptocamp failed: ${url}`);
}

const merc = (lat, lon) => [(lon * 20037508.34) / 180, Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) * 6378137];
const unmerc = (x, y) => [(Math.atan(Math.exp(y / 6378137)) * 360) / Math.PI - 90, (x * 180) / 20037508.34];
const distM = (a, b, c, d) => {
  const k = Math.PI / 180, x = (d - b) * k * Math.cos(((a + c) / 2) * k), y = (c - a) * k;
  return Math.sqrt(x * x + y * y) * 6371000;
};
const norm = (s) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

// 1. All Camptocamp summits in 20 km squares covering the mountains.
const CELL = 20000;
const cells = new Map();
for (const m of mountains) {
  const [x, y] = merc(m.lat, m.lon);
  const key = `${Math.floor(x / CELL)}_${Math.floor(y / CELL)}`;
  cells.set(key, true);
}
const summits = new Map();
let i = 0;
for (const key of cells.keys()) {
  const [cx, cy] = key.split("_").map(Number);
  const bbox = [cx * CELL - 500, cy * CELL - 500, (cx + 1) * CELL + 500, (cy + 1) * CELL + 500].map(Math.round).join(",");
  for (let offset = 0; ; offset += 100) {
    const page = await get(`${API}/waypoints?bbox=${bbox}&wtyp=summit&limit=100&offset=${offset}`, `cell-${key}-${offset}.json`);
    for (const w of page.documents ?? []) {
      const [gx, gy] = JSON.parse(w.geometry.geom).coordinates;
      const [lat, lon] = unmerc(gx, gy);
      summits.set(w.document_id, { id: w.document_id, lat, lon, elevation: w.elevation, names: (w.locales ?? []).map((l) => l.title) });
    }
    if (offset + 100 >= (page.total ?? 0)) break;
  }
  process.stdout.write(`\r  summit search ${++i}/${cells.size} squares, ${summits.size} summits`);
}
console.log();

// 2. Match: same name within 1.5 km, else nearest within 300 m with a similar height.
const all = [...summits.values()];
const matches = new Map();
for (const m of mountains) {
  let best = null;
  for (const s of all) {
    const d = distM(m.lat, m.lon, s.lat, s.lon);
    if (d > 1500) continue;
    const named = s.names.some((n) => norm(n) && norm(n) === norm(m.name));
    const dh = s.elevation != null ? Math.abs(s.elevation - m.heightM) : 0;
    let score = null;
    if (named) score = d;
    else if (d <= 300 && dh <= 40) score = 1500 + d + dh * 5;
    if (score != null && (!best || score < best.score)) best = { s, score, d: Math.round(d), named };
  }
  if (best) matches.set(m.id, best);
}
console.log(`  matched ${matches.size} of ${mountains.length} mountains to Camptocamp summits`);

// 3. Each matched summit's routes.
const out = {};
let j = 0;
for (const [id, { s, d, named }] of matches) {
  const w = await get(`${API}/waypoints/${s.id}`, `wp-${s.id}.json`);
  const routes = (w.associations?.all_routes?.documents ?? []).map((r) => ({
    id: r.document_id,
    title: (r.locales ?? []).find((l) => l.lang === "en")?.title ?? r.locales?.[0]?.title ?? "",
    titlePrefix: (r.locales ?? []).find((l) => l.lang === "en")?.title_prefix ?? r.locales?.[0]?.title_prefix ?? "",
    lang: (r.locales ?? []).find((l) => l.lang === "en") ? "en" : r.locales?.[0]?.lang,
    activities: r.activities ?? [],
    hiking: r.hiking_rating ?? null,
    alpine: r.global_rating ?? null,
    viaFerrata: r.via_ferrata_rating ?? null,
    gainM: r.height_diff_up ?? null,
    days: r.durations ?? [],
    quality: r.quality ?? null,
  }));
  out[id] = { waypoint: s.id, url: `https://www.camptocamp.org/waypoints/${s.id}`, matchedBy: named ? "name" : "position", offsetM: d, routes };
  if (++j % 25 === 0) process.stdout.write(`\r  routes fetched for ${j}/${matches.size}`);
}
console.log(`\r  routes fetched for ${j}/${matches.size}`);
const file = path.join(ROOT, "data/links", `${iso}.camptocamp.json`);
fs.writeFileSync(file, JSON.stringify({ _meta: { source: "Camptocamp.org (CC BY-SA)", generated: new Date().toISOString().slice(0, 10) }, ...out }, null, 1) + "\n");
const withRoutes = Object.values(out).filter((o) => o.routes.length).length;
console.log(`  wrote ${path.relative(ROOT, file)}: ${Object.keys(out).length} summits, ${withRoutes} with routes`);
