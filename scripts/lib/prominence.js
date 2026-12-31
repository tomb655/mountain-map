// Topographic prominence from a digital elevation model.
//
// Method: visit every grid cell from highest to lowest, growing "islands" of land with a union-find.
// A cell with no higher neighbour starts a new island; its summit is that cell. When a cell joins two
// or more islands it is their key col: every island except the one with the highest summit ends there,
// and its summit's prominence is (summit height - col height). This is the standard watershed method.
//
// Each named peak (e.g. from OpenStreetMap) is then matched to the highest DEM summit within
// `matchRadiusM` metres. If there is no DEM summit that close (the peak is only a shoulder of a bigger
// mountain) its prominence is 0.
//
// Limits: the DEM (30 m by default) smooths sharp summits and cols, so values are approximate (typically within
// a few tens of metres). Peaks whose key col lies outside the padded bounding box may be overestimated;
// pad the box generously. The highest peak in the box has no key col inside it: it is returned with
// prominenceM null and unbounded: true.
import { demGrid } from "./dem.js";

export async function computeProminence(points, { padDeg = 0.3, matchRadiusM = 400, demResolution = 30 } = {}) {
  if (!points.length) return new Map();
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

  // Match each point to a DEM summit. Prefer the highest DEM summit within the radius; if there is none
  // (the named point is on a slope or shoulder), its prominence is 0.
  const out = new Map();
  const mPerLat = g.dLat * 111320;
  for (const pt of points) {
    const pr = Math.floor((g.north - pt.lat) / g.dLat);
    const pc = Math.floor((pt.lon - g.west) / g.dLon);
    const cosLat = Math.cos((pt.lat * Math.PI) / 180);
    const mPerLon = g.dLon * 111320 * cosLat;
    const rr0 = Math.ceil(matchRadiusM / mPerLat), cc0 = Math.ceil(matchRadiusM / mPerLon);
    let bestSummit = -1, bestCell = -1;
    for (let dr = -rr0; dr <= rr0; dr++) {
      for (let dc = -cc0; dc <= cc0; dc++) {
        const rr = pr + dr, cc = pc + dc;
        if (rr < 0 || rr >= H || cc < 0 || cc >= W) continue;
        const dy = dr * mPerLat, dx = dc * mPerLon;
        if (dx * dx + dy * dy > matchRadiusM * matchRadiusM) continue;
        const cell = rr * W + cc;
        if (bestCell === -1 || elev[cell] > elev[bestCell]) bestCell = cell;
        if ((!Number.isNaN(prom[cell]) || unbounded.has(cell)) && (bestSummit === -1 || elev[cell] > elev[bestSummit])) bestSummit = cell;
      }
    }
    if (bestCell === -1) continue;
    const cell = bestSummit !== -1 ? bestSummit : bestCell;
    const v = prom[cell];
    const isUnbounded = unbounded.has(cell);
    out.set(pt.sourceId, {
      prominenceM: isUnbounded ? null : Number.isNaN(v) ? 0 : Math.round(v),
      unbounded: isUnbounded,
      demHeightM: Math.round(elev[cell]),
      demSummit: bestSummit !== -1 ? bestSummit : null,
    });
  }
  return out;
}
