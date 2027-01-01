// Topographic prominence from a digital elevation model.
//
// Method: visit every grid cell from highest to lowest, growing "islands" of land with a union-find.
// A cell with no higher neighbour starts a new island; its summit is that cell. When a cell joins two
// or more islands it is their key col: every island except the one with the highest summit ends there,
// and its summit's prominence is (summit height - col height). This is the standard watershed method.
//
// Named peaks (e.g. from OpenStreetMap) are then matched to DEM summits within `matchRadiusM` metres.
// Summits are handed out in order of prominence, each to the HIGHEST named peak near it that has none
// yet. This keeps a big mountain's prominence on its main summit even where the DEM's smoothing makes
// a nearby subsidiary top look higher (e.g. Dufourspitze and Nordend on Monte Rosa). A named peak left
// without a summit is a shoulder or duplicate of a bigger one: its prominence is 0.
//
// Points far apart (e.g. the Valais and the Bernina) are processed in separate DEM boxes, so a 30 m
// grid stays a manageable size.
//
// Summit heights: the Copernicus surface model badly under-reads sharp summits (Finsteraarhorn reads
// about 4,090 m against a surveyed 4,274 m), which can make a higher peak look lower than its neighbour.
// So the surveyed heights of named peaks (`burnIn`, by default the points themselves) are written into
// the grid at their positions before the calculation. Prominence is then (surveyed summit height minus
// the DEM's key col height). Cols are broad and the DEM reads them much better.
//
// Limits: the DEM (30 m by default) smooths sharp summits and cols, so values are approximate (typically within
// a few tens of metres). Peaks whose key col lies outside the padded bounding box may be overestimated;
// pad the box generously. The highest peak in the box has no key col inside it: it is returned with
// prominenceM null and unbounded: true.
import { demGrid } from "./dem.js";

export async function computeProminence(points, { padDeg = 0.3, matchRadiusM = 400, demResolution = 30, burnIn = points } = {}) {
  // Single-linkage clusters: points closer than `gap` degrees (in both lat and lon) share a DEM box.
  const gap = 2 * padDeg + 0.2;
  const root = points.map((_, i) => i);
  const f = (i) => (root[i] === i ? i : (root[i] = f(root[i])));
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++)
      if (Math.abs(points[i].lat - points[j].lat) < gap && Math.abs(points[i].lon - points[j].lon) < gap) root[f(i)] = f(j);
  const groups = new Map();
  points.forEach((pt, i) => (groups.get(f(i)) ?? groups.set(f(i), []).get(f(i))).push(pt));
  const result = new Map();
  let tag = 0;
  for (const group of groups.values()) {
    for (const [k, v] of await prominenceForBox(group, { padDeg, matchRadiusM, demResolution, burnIn, tag: tag++ })) result.set(k, v);
  }
  return result;
}

async function prominenceForBox(points, { padDeg, matchRadiusM, demResolution, burnIn, tag }) {
  const lats = points.map((pt) => pt.lat);
  const lons = points.map((pt) => pt.lon);
  const box = {
    west: Math.min(...lons) - padDeg,
    east: Math.max(...lons) + padDeg,
    south: Math.min(...lats) - padDeg,
    north: Math.max(...lats) + padDeg,
  };
  const g = await demGrid(box, demResolution);
  const { width: W, height: H, elev } = g;
  const N = W * H;
  // How far the DEM under-reads a point: surveyed height minus the highest DEM cell within ~100 m.
  // Measured before burning in, and used to flag prominence values that are only that under-reading.
  const nearbyMax = (lat, lon) => {
    const r0 = Math.floor((g.north - lat) / g.dLat), c0 = Math.floor((lon - g.west) / g.dLon);
    const k = Math.max(1, Math.round(100 / (g.dLat * 111320)));
    let m = -Infinity;
    for (let dr = -k; dr <= k; dr++) for (let dc = -k; dc <= k; dc++) {
      const r = r0 + dr, c = c0 + dc;
      if (r >= 0 && r < H && c >= 0 && c < W) m = Math.max(m, elev[r * W + c]);
    }
    return m;
  };
  const underread = new Map(points.map((pt) => [pt.sourceId, pt.heightM == null ? 0 : Math.max(0, pt.heightM - nearbyMax(pt.lat, pt.lon))]));
  // An OSM height far above the terrain is a typo (9118 for 911.8, or feet): never burn it in.
  const BAD_ELE_M = 600;
  const badEle = (b) => b.heightM != null && b.heightM - nearbyMax(b.lat, b.lon) > BAD_ELE_M;
  // Write surveyed summit heights into the grid (only ever raising it).
  for (const b of burnIn) {
    if (b.heightM == null || badEle(b)) continue;
    const r = Math.floor((g.north - b.lat) / g.dLat), c = Math.floor((b.lon - g.west) / g.dLon);
    if (r < 0 || r >= H || c < 0 || c >= W) continue;
    if (b.heightM > elev[r * W + c]) elev[r * W + c] = b.heightM;
  }

  // Sort cells by height, highest first: counting sort on decimetres (fast and memory-light).
  const q = (v) => Math.max(0, Math.round(v * 10));
  let maxQ = 0;
  for (let i = 0; i < N; i++) if (q(elev[i]) > maxQ) maxQ = q(elev[i]);
  const counts = new Uint32Array(maxQ + 2);
  for (let i = 0; i < N; i++) counts[maxQ - q(elev[i]) + 1]++;
  for (let k = 1; k < counts.length; k++) counts[k] += counts[k - 1];
  const order = new Uint32Array(N);
  for (let i = 0; i < N; i++) order[counts[maxQ - q(elev[i])]++] = i;

  const parent = new Int32Array(N).fill(-1);
  const summitOf = new Int32Array(N).fill(-1); // valid at island roots
  const prom = new Float32Array(N).fill(NaN); // valid at summit cells
  const find = (x) => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    while (parent[x] !== r) { const n = parent[x]; parent[x] = r; x = n; }
    return r;
  };
  const roots = new Int32Array(8);
  for (let k = 0; k < N; k++) {
    const c = order[k];
    const r = (c / W) | 0, col = c - r * W;
    let nRoots = 0;
    for (let dr = -1; dr <= 1; dr++) {
      const rr = r + dr;
      if (rr < 0 || rr >= H) continue;
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const cc = col + dc;
        if (cc < 0 || cc >= W) continue;
        const nb = rr * W + cc;
        if (parent[nb] === -1) continue;
        const root = find(nb);
        let seen = false;
        for (let j = 0; j < nRoots; j++) if (roots[j] === root) { seen = true; break; }
        if (!seen) roots[nRoots++] = root;
      }
    }
    if (nRoots === 0) {
      parent[c] = c;
      summitOf[c] = c;
      continue;
    }
    // The island with the highest summit survives; the others end at this col.
    let best = roots[0];
    for (let j = 1; j < nRoots; j++) if (elev[summitOf[roots[j]]] > elev[summitOf[best]]) best = roots[j];
    for (let j = 0; j < nRoots; j++) {
      const rt = roots[j];
      if (rt === best) continue;
      const s = summitOf[rt];
      prom[s] = elev[s] - elev[c];
      parent[rt] = best;
    }
    parent[c] = best;
  }
  // Islands that never merged (normally just the highest one in the box): their key col lies outside
  // the box, so the prominence is unknown. Mark them; callers treat them as prominent but show no figure.
  const unbounded = new Set();
  for (let i = 0; i < N; i++) if (parent[i] === i) unbounded.add(summitOf[i]);

  // Collect the DEM summits within the radius of each named point.
  const isSummit = (cell) => !Number.isNaN(prom[cell]) || unbounded.has(cell);
  const mPerLat = g.dLat * 111320;
  const near = new Map(); // summit cell -> [point]
  for (const pt of points) {
    const pr = Math.floor((g.north - pt.lat) / g.dLat);
    const pc = Math.floor((pt.lon - g.west) / g.dLon);
    const mPerLon = g.dLon * 111320 * Math.cos((pt.lat * Math.PI) / 180);
    const rr0 = Math.ceil(matchRadiusM / mPerLat), cc0 = Math.ceil(matchRadiusM / mPerLon);
    for (let dr = -rr0; dr <= rr0; dr++) {
      for (let dc = -cc0; dc <= cc0; dc++) {
        const rr = pr + dr, cc = pc + dc;
        if (rr < 0 || rr >= H || cc < 0 || cc >= W) continue;
        const dy = dr * mPerLat, dx = dc * mPerLon;
        if (dx * dx + dy * dy > matchRadiusM * matchRadiusM) continue;
        const cell = rr * W + cc;
        if (isSummit(cell)) (near.get(cell) ?? near.set(cell, []).get(cell)).push(pt);
      }
    }
  }
  // Hand out summits, most prominent first, each to the highest named point near it without one.
  const summits = [...near.keys()].sort((a, b) => (unbounded.has(b) - unbounded.has(a)) || prom[b] - prom[a]);
  const out = new Map();
  for (const cell of summits) {
    const cands = near.get(cell).filter((pt) => !out.has(pt.sourceId));
    if (!cands.length) continue;
    cands.sort((a, b) => (b.heightM ?? 0) - (a.heightM ?? 0) || String(a.name).length - String(b.name).length);
    if (badEle(cands[0])) {
      out.set(cands[0].sourceId, { prominenceM: null, unbounded: false, demHeightM: null, demSummit: null, underreadM: null, unreliable: true, badEle: true });
      continue;
    }
    const isUnbounded = unbounded.has(cell);
    const pm = isUnbounded ? null : Math.round(prom[cell]);
    const ur = Math.round(underread.get(cands[0].sourceId) ?? 0);
    out.set(cands[0].sourceId, {
      prominenceM: pm,
      unbounded: isUnbounded,
      demHeightM: Math.round(elev[cell]),
      demSummit: `${tag}:${cell}`,
      underreadM: ur,
      // A burned-in top beside a higher one gets a "prominence" that is really just the DEM's
      // under-reading. Flag values that do not clearly exceed it.
      unreliable: pm != null && pm < ur + 30,
    });
  }
  for (const pt of points) if (!out.has(pt.sourceId)) out.set(pt.sourceId, { prominenceM: 0, unbounded: false, demHeightM: null, demSummit: null, underreadM: null, unreliable: false });
  return out;
}
