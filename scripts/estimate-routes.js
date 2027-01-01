// Estimates a walking route for every mountain in public/data/<ISO>.json from open data, and writes
// data/routes/<ISO>.json. The build (scripts/build-country.js) uses these estimates to fill in route
// fields that the drafted content leaves empty, and to outline mountains that have no drafted content.
//
// Method, for each summit:
//   1. Download OpenStreetMap paths, roads, lift and railway stations, named car parks and villages
//      around it (Overpass API; cached in data/cache/routes/<ISO>/).
//   2. Find the cheapest route on the path network from the summit to the nearest start point: a
//      public road open to cars, a lift station or a railway station. Path cost is length, weighted
//      up for harder SAC grades (sac_scale) and via ferratas, so the route prefers the easier way up,
//      as normal routes usually do. If no path reaches the summit, the last part is a straight line
//      (recorded as offPathM); summits more than 1.5 km (3 km in Norway, Sweden and Iceland) from any path get no estimate.
//   3. Sample the Copernicus DEM (90 m) along the route for the ascent. The summit uses its surveyed
//      height. Distance and ascent are for the round trip, out and back by the same route.
//   4. Record the hardest SAC grade on the route, any via ferrata, the start's name and the nearest
//      village or town.
//
// These are estimates of the shortest mapped route, not a described normal route: the app labels them
// as such. Usage: node scripts/estimate-routes.js <ISO> [--refresh]
import fs from "node:fs";
import path from "node:path";
import { p, readJson, writeJson } from "./lib/paths.js";
import { demSampler } from "./lib/dem.js";
import { buildGraph, cheapestRoute, edgeBetween, climbs, distM, DRIVABLE } from "./lib/routing.js";

const iso = process.argv[2];
const refresh = process.argv.includes("--refresh");
if (!iso) {
  console.error("Usage: node scripts/estimate-routes.js <ISO> [--refresh]");
  process.exit(1);
}

// The map is downloaded in TILE x TILE degree tiles, each once (cached). A summit's route is searched
// on its own tile plus RING tiles all round (2 for the long walk-ins of Scotland and Ireland).
const SPARSE = iso === "GB" || iso === "IE"; // long walk-ins, sparse path network: bigger tiles
const PYRENEES = (lat) => iso === "ES" || iso === "AD" || (iso === "FR" && lat < 43.5);
const TILE = SPARSE ? 0.2 : 0.1;
const RING = 1;
const PAUSE_MS = 8000; // between Overpass requests, to stay within the public servers' fair use
// Summits further than this from any path get no estimate. Norway's fells are often climbed over
// open, pathless ground, so allow a longer off-path finish there.
const MAX_SNAP_M = ["NO", "SE", "IS"].includes(iso) ? 3000 : 1500;
// Public Overpass servers, tried in turn when one is busy or throttling.
const ENDPOINTS = [
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
const CACHE = p("data/cache/routes", iso);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastRequest = 0;
async function overpass(query) {
  let wait = 60000;
  for (let attempt = 0; attempt < 12; attempt++) {
    await sleep(Math.max(0, lastRequest + PAUSE_MS - Date.now()));
    lastRequest = Date.now();
    const url = ENDPOINTS[attempt % ENDPOINTS.length];
    try {
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "mountain-map-route-estimator/0.1" },
        body: "data=" + encodeURIComponent(query),
        signal: AbortSignal.timeout(300000),
      });
      if (resp.ok) {
        const text = await resp.text();
        if (text.trimStart().startsWith("{")) return JSON.parse(text);
      }
      process.stdout.write(`(${resp.status})`);
    } catch (e) {
      process.stdout.write(`(${e.code ?? e.message})`);
    }
    await sleep(wait);
    wait = Math.min(wait * 2, 600000);
  }
  throw new Error("Overpass failed repeatedly");
}

async function loadCell(key, [s, w, n, e]) {
  const file = path.join(CACHE, `${key}.json`);
  if (!refresh && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const bbox = `${s.toFixed(4)},${w.toFixed(4)},${n.toFixed(4)},${e.toFixed(4)}`;
  // Two plain requests per tile: some mirrors refuse longer queries with regex filters, so road
  // types are filtered in lib/routing.js instead.
  const head = `[out:json][timeout:300][bbox:${bbox}];`;
  const roads = `${head}way["highway"];out body geom qt;`;
  const extras = `${head}(way["aerialway"="cable_car"];way["aerialway"="gondola"];way["aerialway"="mixed_lift"];way["aerialway"="chair_lift"];);out body geom qt;(node["aerialway"="station"];node["railway"="station"];node["railway"="halt"];node["amenity"="parking"]["name"];way["amenity"="parking"]["name"];node["place"="city"];node["place"="town"];node["place"="village"];);out body center qt;`;
  const data = await overpass(roads);
  data.elements = [...(data.elements ?? []), ...((await overpass(extras)).elements ?? [])];
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
  return data;
}

async function main() {
  const mountains = readJson(p("public/data", `${iso}.json`), null);
  if (!mountains) throw new Error(`public/data/${iso}.json not found: build the country first`);
  const sample = demSampler(90);
  const groups = new Map();
  for (const m of mountains) {
    const key = `${Math.floor(m.lat / TILE)}_${Math.floor(m.lon / TILE)}`;
    (groups.get(key) ?? groups.set(key, []).get(key)).push(m);
  }
  const out = {
    _meta: {
      generated: new Date().toISOString().slice(0, 10),
      method:
        "Cheapest route on OpenStreetMap paths (weighted for SAC grade) from the summit to the nearest road open to cars, lift station or railway station; out and back. Ascent from Copernicus DEM GLO-90 with the surveyed summit height.",
      attribution: "© OpenStreetMap contributors (ODbL); Copernicus DEM GLO-90 (© DLR, Airbus; EU/ESA)",
    },
  };
  const tileBox = (ty, tx) => [ty * TILE, tx * TILE, (ty + 1) * TILE, (tx + 1) * TILE];
  let done = 0, failed = 0, k = 0;
  console.log(`Estimating routes for ${mountains.length} ${iso} mountains (${groups.size} summit tiles, ${TILE} degree tiles, ring ${RING})`);
  for (const [key, ms] of groups) {
    k++;
    const [ty, tx] = key.split("_").map(Number);
    process.stdout.write(`  [${k}/${groups.size}] ${key} (${ms.length} summits) `);
    // A way crossing a tile edge comes back from both tiles; keep the copy with the most geometry.
    const byId = new Map();
    const filled = (el) => (el.geometry ?? []).filter(Boolean).length;
    for (let dy = -RING; dy <= RING; dy++)
      for (let dx = -RING; dx <= RING; dx++) {
        const data = await loadCell(`${ty + dy}_${tx + dx}`, tileBox(ty + dy, tx + dx));
        for (const el of data.elements ?? []) {
          const id = `${el.type}${el.id}`;
          const old = byId.get(id);
          if (!old || filled(el) > filled(old)) byId.set(id, el);
        }
      }
    const elements = [...byId.values()];
    const g = buildGraph(elements);
    process.stdout.write(`${g.lat.length} nodes `);
    const nearestPlaceTo = (lat, lon) => {
      const byDist = g.places.map((q) => ({ ...q, d: distM(q.lat, q.lon, lat, lon) })).sort((x, y) => x.d - y.d);
      const p = byDist.find((q) => q.place !== "hamlet") ?? byDist[0];
      return p ? { name: p.name, place: p.place, km: +(p.d / 1000).toFixed(1) } : null;
    };
    for (const m of ms) {
      const snap = g.nearest(m.lat, m.lon, MAX_SNAP_M, g.reachesStart);
      if (!snap) {
        out[m.id] = { status: "no-path", nearestPlace: nearestPlaceTo(m.lat, m.lon) };
        failed++;
        continue;
      }
      // Lifts and railways that end near the summit (Snowdon, Säntis, the Cairngorm funicular) make
      // the "route" a stroll from the top station, so ignore stations less than 350 m below the summit.
      const skip = new Set();
      for (const [node, st] of g.startInfo) {
        if (st.kind === "road") continue;
        // British and Irish hillwalks start from roads or mainline stations (Corrour, Rannoch); ski
        // lifts and tourist railways (Snowdon, the Cairngorm funicular) aren't used as starts.
        if (SPARSE && (st.kind === "lift" || st.tourist)) {
          skip.add(node);
          continue;
        }
        // Pyrenean ski chairlifts rarely run in summer, so walks there start from the road.
        if (st.chair && PYRENEES(g.lat[node])) {
          skip.add(node);
          continue;
        }
        if (distM(g.lat[node], g.lon[node], m.lat, m.lon) > 15000) continue;
        if (m.heightM - (await sample(g.lat[node], g.lon[node])) < 350) skip.add(node);
      }
      const route = cheapestRoute(g, snap.node, skip) ?? cheapestRoute(g, snap.node);
      if (!route) {
        out[m.id] = { status: "no-start", offPathM: Math.round(snap.d), nearestPlace: nearestPlaceTo(m.lat, m.lon) };
        failed++;
        continue;
      }
      // Route geometry from the start up to the summit, with the off-path part added at the end.
      const nodes = route.nodes;
      let lengthM = 0, maxSac = 0, viaFerrata = false, bridgedM = 0;
      const pts = [];
      for (let i = 0; i < nodes.length; i++) {
        const u = nodes[i];
        if (i > 0) {
          const e = edgeBetween(g, nodes[i - 1], u);
          lengthM += e[1];
          if (e[6]) bridgedM += e[1];
          maxSac = Math.max(maxSac, e[3]);
          viaFerrata ||= e[4];
          // Resample long edges every 30 m.
          const steps = Math.floor(e[1] / 30);
          for (let s = 1; s <= steps; s++) {
            const f = s / (steps + 1);
            pts.push([g.lat[nodes[i - 1]] + (g.lat[u] - g.lat[nodes[i - 1]]) * f, g.lon[nodes[i - 1]] + (g.lon[u] - g.lon[nodes[i - 1]]) * f]);
          }
        }
        pts.push([g.lat[u], g.lon[u]]);
      }
      const offSteps = Math.floor(snap.d / 30);
      const [la0, lo0] = [g.lat[snap.node], g.lon[snap.node]];
      for (let s = 1; s <= offSteps; s++) {
        const f = s / (offSteps + 1);
        pts.push([la0 + (m.lat - la0) * f, lo0 + (m.lon - lo0) * f]);
      }
      lengthM += snap.d;
      const profile = [];
      for (const [la, lo] of pts) profile.push(await sample(la, lo));
      profile.push(m.heightM);
      const { up, down } = climbs(profile);
      const startEl = profile[0];
      // The route as drawn on the map: start to summit, [lat, lon, eleM], simplified to about 10 m.
      const line = simplifyLine([...pts.map(([la, lo], i) => [la, lo, profile[i]]), [m.lat, m.lon, m.heightM]], 10).map(
        ([la, lo, el]) => [+la.toFixed(5), +lo.toFixed(5), Math.round(el)],
      );

      const startNode = route.end;
      const st = g.startInfo.get(startNode);
      let startName, startKind, parking = "";
      if (st) {
        startKind = st.kind;
        startName = st.name;
      } else {
        startKind = "road";
        const park = g.parkings
          .filter((q) => q.lat != null)
          .map((q) => ({ ...q, d: distM(q.lat, q.lon, g.lat[startNode], g.lon[startNode]) }))
          .sort((x, y) => x.d - y.d)[0];
        if (park && park.d < 600) startName = parking = park.name;
        else {
          const e = g.adj[startNode].map((x) => g.ways[x[5]]).find((w) => w && w.name && DRIVABLE.test(w.highway));
          startName = e ? e.name : "";
        }
      }
      // Nearest village, town or city to the start; a hamlet only when none is loaded (Norway).
      const place = nearestPlaceTo(g.lat[startNode], g.lon[startNode]);
      out[m.id] = {
        status: "ok",
        oneWayKm: +(lengthM / 1000).toFixed(2),
        distanceKm: +((2 * lengthM) / 1000).toFixed(1),
        ascentM: Math.round(up + down),
        startElevationM: Math.round(startEl),
        start: { kind: startKind, name: startName, parking, lat: +g.lat[startNode].toFixed(5), lon: +g.lon[startNode].toFixed(5) },
        offPathM: Math.round(snap.d),
        gapsM: Math.round(bridgedM),
        line,
        maxSac,
        viaFerrata,
        nearestPlace: place,
      };
      done++;
    }
    console.log(`done (${done} ok, ${failed} without estimate so far)`);
    saveRoutes(out);
  }
  // Remote summits (Sarek, the Norwegian fells) can have no village in the tiles round them: fall back
  // to the nearest village or town in any tile downloaded for the country.
  const orphans = Object.values(out).filter((r) => r && !r.nearestPlace);
  if (orphans.length) {
    const all = [];
    for (const f of fs.readdirSync(CACHE).filter((n) => n.endsWith(".json"))) {
      for (const el of JSON.parse(fs.readFileSync(path.join(CACHE, f), "utf8")).elements ?? []) {
        const t = el.tags ?? {};
        const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
        if (t.name && ["city", "town", "village"].includes(t.place) && lat != null) all.push({ name: t.name, place: t.place, lat, lon });
      }
    }
    // scripts/osm-places.py writes every settlement in the extract, hamlets included, for this case.
    const placesFile = p("data/cache", `places-${iso}.json`);
    if (fs.existsSync(placesFile)) all.push(...JSON.parse(fs.readFileSync(placesFile, "utf8")));
    const coords = new Map(mountains.map((m) => [m.id, m]));
    for (const [id, r] of Object.entries(out)) {
      const m = coords.get(id);
      if (!r || r.nearestPlace || !m || !all.length) continue;
      let best = null, bd = Infinity;
      // A village up to 1.5 times further away is preferred to a closer hamlet.
      for (const q of all) {
        const d = distM(q.lat, q.lon, m.lat, m.lon) * (q.place === "hamlet" ? 1.5 : 1);
        if (d < bd) (bd = d), (best = q);
      }
      if (best && bd < 60000) {
        const km = distM(best.lat, best.lon, m.lat, m.lon) / 1000;
        r.nearestPlace = { name: best.name, place: best.place, km: +km.toFixed(1) };
      }
    }
    console.log(`  nearest village for remote summits: ${orphans.filter((r) => r.nearestPlace).length} of ${orphans.length}`);
  }
  saveRoutes(out);
  console.log(`Wrote data/routes/${iso}.json: ${done} estimates, ${failed} without (no path within ${MAX_SNAP_M} m or no start found).`);
}

main().catch((e) => {
  console.error(`\nERROR: ${e.message}`);
  process.exit(1);
});

// Douglas-Peucker on a local flat projection: drops points within tolM of the simplified line.
function simplifyLine(pts, tolM) {
  if (pts.length < 3) return pts;
  const k = Math.cos((pts[0][0] * Math.PI) / 180);
  const xy = pts.map(([la, lo]) => [lo * 111320 * k, la * 110540]);
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = xy[a], [bx, by] = xy[b];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    let worst = -1, worstD = tolM;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = xy[i];
      const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > worstD) (worst = i), (worstD = d);
    }
    if (worst > 0) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

// Route lines are large, so they go to the git-ignored cache (data/cache/lines/<ISO>.json) and the
// committed data/routes/<ISO>.json keeps only the figures. build-country.js joins them again.
function saveRoutes(out) {
  const lines = {};
  const figures = {};
  for (const [id, r] of Object.entries(out)) {
    if (r?.line) {
      lines[id] = r.line;
      const { line, ...rest } = r;
      figures[id] = rest;
    } else figures[id] = r;
  }
  writeJson(p("data/routes", `${iso}.json`), figures);
  fs.mkdirSync(p("data/cache/lines"), { recursive: true });
  writeJson(p("data/cache/lines", `${iso}.json`), lines);
}
