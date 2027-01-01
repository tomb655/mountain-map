// Routing on OpenStreetMap paths, used by scripts/estimate-routes.js. See that file for the method.
export const MAX_ROUTE_M = 40000; // give up beyond this one-way distance
export const SAC = { hiking: 1, mountain_hiking: 2, demanding_mountain_hiking: 3, alpine_hiking: 4, demanding_alpine_hiking: 5, difficult_alpine_hiking: 6 };
const SAC_COST = [1, 1, 1.1, 1.35, 1.8, 2.6, 3.5];
const VIA_FERRATA_COST = 3;
const NO = new Set(["no", "private", "agricultural", "forestry", "delivery", "permit", "military"]);
const NOT_WALKABLE = /^(motorway|motorway_link|construction|proposed|raceway|bus_guideway|platform|corridor|elevator|abandoned|razed|disused|planned|bus_stop|emergency_bay)$/;
export const DRIVABLE = /^(trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|service|road)$/;

const R = 6371000;
const toRad = (d) => (d * Math.PI) / 180;
export function distM(lat1, lon1, lat2, lon2) {
  const x = toRad(lon2 - lon1) * Math.cos(toRad((lat1 + lat2) / 2));
  const y = toRad(lat2 - lat1);
  return Math.sqrt(x * x + y * y) * R;
}

// --- Graph -----------------------------------------------------------------------------------------
export function buildGraph(elements) {
  const index = new Map();
  const lat = [], lon = [];
  const adj = []; // per node: [neighbour, lengthM, cost, sac, viaFerrata, wayIdx]
  const drivable = new Set();
  const ways = [];
  const nodeOf = (id, la, lo) => {
    let i = index.get(id);
    if (i === undefined) {
      i = lat.length;
      index.set(id, i);
      lat.push(la);
      lon.push(lo);
      adj.push([]);
    }
    return i;
  };
  const stations = [], parkings = [], places = [], liftEnds = [], liftStationNames = [];
  for (const el of elements) {
    const t = el.tags ?? {};
    if (el.type === "way" && t.highway && el.geometry && !NOT_WALKABLE.test(t.highway)) {
      if (t.foot === "no" || (t.access === "no" && !/^(yes|designated|permissive)$/.test(t.foot ?? ""))) continue;
      if (t.area === "yes") continue;
      const isVF = t.highway === "via_ferrata" || "via_ferrata_scale" in t;
      const sac = SAC[t.sac_scale] ?? 0;
      const factor = isVF ? VIA_FERRATA_COST : SAC_COST[sac];
      const carOk =
        (DRIVABLE.test(t.highway) || (t.highway === "track" && /^(yes|designated)$/.test(t.motor_vehicle ?? t.motorcar ?? ""))) &&
        !NO.has(t.access ?? "") && !NO.has(t.vehicle ?? "") && !NO.has(t.motor_vehicle ?? "") && !NO.has(t.motorcar ?? "") &&
        t.service !== "driveway";
      const wayIdx = ways.push({ name: t.name ?? t.ref ?? "", highway: t.highway }) - 1;
      let prev = -1;
      el.nodes.forEach((nid, k) => {
        const g = el.geometry[k];
        if (!g) return void (prev = -1);
        const i = nodeOf(nid, g.lat, g.lon);
        if (carOk) drivable.add(i);
        if (prev >= 0) {
          const L = distM(lat[prev], lon[prev], lat[i], lon[i]);
          adj[prev].push([i, L, L * factor, sac, isVF, wayIdx]);
          adj[i].push([prev, L, L * factor, sac, isVF, wayIdx]);
        }
        prev = i;
      });
    } else if (el.type === "way" && /^(cable_car|gondola|mixed_lift|chair_lift)$/.test(t.aerialway ?? "") && el.geometry?.length && !/^(private|no|military|permit)$/.test(t.access ?? "") && !/military|bundesheer|armee|materialseilbahn|goods/i.test(`${t.name ?? ""} ${t.usage ?? ""} ${t.operator ?? ""}`)) {
      // Passenger lifts only: both ends are possible start points (goods ropeways to huts are not).
      const g = el.geometry.filter(Boolean);
      for (const end of [g[0], g[g.length - 1]]) liftEnds.push({ kind: "lift", chair: t.aerialway === "chair_lift", name: t.name ?? "", lat: end.lat, lon: end.lon });
    } else if (el.type === "node" && t.aerialway === "station") liftStationNames.push({ name: t.name ?? "", lat: el.lat, lon: el.lon });
    else if (el.type === "node" && /^(station|halt)$/.test(t.railway ?? "")) stations.push({ kind: "rail", name: t.name ?? "", lat: el.lat, lon: el.lon, tourist: t.usage === "tourism" || t.station === "funicular" });
    else if (t.amenity === "parking" && t.name) parkings.push({ name: t.name, lat: el.lat ?? el.center?.lat, lon: el.lon ?? el.center?.lon });
    else if (t.place && t.name) places.push({ name: t.name, place: t.place, lat: el.lat, lon: el.lon });
  }
  // Spatial hash for snapping points to the nearest graph node.
  const G = 0.005;
  const grid = new Map();
  for (let i = 0; i < lat.length; i++) {
    if (!adj[i].length) continue;
    const k = `${Math.floor(lat[i] / G)},${Math.floor(lon[i] / G)}`;
    (grid.get(k) ?? grid.set(k, []).get(k)).push(i);
  }
  // Nearest graph node within maxM metres, optionally only nodes passing accept(node).
  const nearest = (la, lo, maxM, accept = null) => {
    const rings = Math.ceil(maxM / (G * 111320 * Math.cos(toRad(la)))) + 1;
    const r0 = Math.floor(la / G), c0 = Math.floor(lo / G);
    let best = -1, bestD = maxM;
    for (let dr = -rings; dr <= rings; dr++)
      for (let dc = -rings; dc <= rings; dc++)
        for (const i of grid.get(`${r0 + dr},${c0 + dc}`) ?? []) {
          if (accept && !accept(i)) continue;
          const d = distM(la, lo, lat[i], lon[i]);
          if (d < bestD) (bestD = d), (best = i);
        }
    return best < 0 ? null : { node: best, d: bestD };
  };
  // Connected components (union-find), so mapped path fragments can be joined and summits snapped
  // to a part of the network that reaches a start.
  const parent = Int32Array.from({ length: lat.length }, (_, i) => i);
  const find = (x) => { while (parent[x] !== x) x = parent[x] = parent[parent[x]]; return x; };
  for (let i = 0; i < lat.length; i++) for (const e of adj[i]) { const a = find(i), b = find(e[0]); if (a !== b) parent[a] = b; }
  // Hill paths are often mapped in pieces. Join each dead end to the nearest node of another
  // component within BRIDGE_M; the gap counts as off-path walking and costs double.
  const BRIDGE_M = 300;
  for (let i = 0; i < lat.length; i++) {
    if (adj[i].length !== 1) continue;
    const ci = find(i);
    const b = nearest(lat[i], lon[i], BRIDGE_M, (j) => find(j) !== ci);
    if (!b) continue;
    adj[i].push([b.node, b.d, b.d * 2, 0, false, -1, true]);
    adj[b.node].push([i, b.d, b.d * 2, 0, false, -1, true]);
    const a = find(i), c = find(b.node);
    if (a !== c) parent[a] = c;
  }
  // Name each lift end after the station node there, if one is mapped.
  for (const end of liftEnds) {
    const st = liftStationNames.find((q) => q.name && distM(q.lat, q.lon, end.lat, end.lon) < 80);
    if (st) end.name = st.name;
    stations.push(end);
  }
  // Lift and railway stations are start points: attach each to its nearest path node.
  const startInfo = new Map(); // node -> {kind, name}
  for (const st of stations) {
    const s = nearest(st.lat, st.lon, 150);
    if (s && !startInfo.has(s.node)) startInfo.set(s.node, st);
  }
  // Components that contain a start point; summits snap to these.
  const startComps = new Set();
  for (const n of drivable) startComps.add(find(n));
  for (const n of startInfo.keys()) startComps.add(find(n));
  const reachesStart = (n) => startComps.has(find(n));
  return { lat, lon, adj, drivable, ways, startInfo, parkings, places, nearest, reachesStart };
}

// Dijkstra from the summit's nearest node to the first start point.
// skip: start nodes to ignore (e.g. summit stations of lifts and railways).
export function cheapestRoute(g, from, skip) {
  const n = g.lat.length;
  const cost = new Float64Array(n).fill(Infinity);
  const len = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const heap = [[0, from]];
  cost[from] = 0;
  len[from] = 0;
  const push = (item) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const pi = (i - 1) >> 1;
      if (heap[pi][0] <= heap[i][0]) break;
      [heap[pi], heap[i]] = [heap[i], heap[pi]];
      i = pi;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [c, u] = pop();
    if (c > cost[u]) continue;
    if (len[u] > MAX_ROUTE_M) return null;
    if ((g.drivable.has(u) || g.startInfo.has(u)) && !skip?.has(u)) {
      const nodes = [];
      for (let v = u; v !== -1; v = prev[v]) nodes.push(v);
      return { end: u, nodes }; // start first, summit's nearest node last
    }
    for (const [v, L, w] of g.adj[u]) {
      const nc = c + w;
      if (nc < cost[v]) {
        cost[v] = nc;
        len[v] = len[u] + L;
        prev[v] = u;
        push([nc, v]);
      }
    }
  }
  return null;
}

export function edgeBetween(g, a, b) {
  let best = null;
  for (const e of g.adj[a]) if (e[0] === b && (!best || e[1] < best[1])) best = e;
  return best;
}

// Total ascent along an elevation profile with a hysteresis threshold, so DEM noise is not counted.
export function climbs(profile, threshold = 8) {
  let up = 0, down = 0, ref = profile[0];
  for (const z of profile) {
    if (z - ref >= threshold) (up += z - ref), (ref = z);
    else if (ref - z >= threshold) (down += ref - z), (ref = z);
  }
  return { up, down };
}

