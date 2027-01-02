// Elevation profile of a peak's estimated route (Mountain.route.line), drawn as a small SVG.
import { distanceKm } from "./util";
import { height, distance, climb } from "./units";

type Pt = [number, number, number];

/** Distance along the line (km) and the climbing on the way up (m). */
export function routeStats(line: Pt[]) {
  let km = 0;
  let up = 0;
  const along = [0];
  for (let i = 1; i < line.length; i++) {
    km += distanceKm({ lat: line[i - 1][0], lon: line[i - 1][1] }, { lat: line[i][0], lon: line[i][1] });
    along.push(km);
    const d = line[i][2] - line[i - 1][2];
    if (d > 0) up += d;
  }
  return { km, up, along };
}

/** `measured`: a line drawn with the measuring tool (no route button, and "at the end", not the summit). */
export function profileHtml(line: Pt[] | undefined, opts: { measured?: boolean } = {}): string {
  if (!line || line.length < 2 || line.some((p) => !Number.isFinite(p[2]))) return "";
  const { km, up, along } = routeStats(line);
  if (km <= 0) return "";
  const eles = line.map((p) => p[2]);
  const lo = Math.min(...eles);
  const hi = Math.max(...eles);
  const span = Math.max(hi - lo, 50);
  const W = 300;
  const H = 96;
  const pad = { l: 4, r: 4, t: 8, b: 4 };
  const X = (d: number) => pad.l + (d / km) * (W - pad.l - pad.r);
  const Y = (e: number) => pad.t + (1 - (e - lo) / span) * (H - pad.t - pad.b);
  const pts = line.map((p, i) => `${X(along[i]).toFixed(1)},${Y(p[2]).toFixed(1)}`);
  const area = `M${X(0).toFixed(1)},${H} L${pts.join(" L")} L${X(km).toFixed(1)},${H} Z`;
  const label = opts.measured
    ? `Height along the measured line: from ${height(eles[0])} at the start to ${height(eles[eles.length - 1])} at the end, highest ${height(hi)}, over ${distance(km)}.`
    : `Elevation profile of the estimated route: from ${height(eles[0])} at the start to ${height(eles[eles.length - 1])} at the summit, over ${distance(km)} with about ${climb(up)} of climbing.`;
  return (
    `<figure class="profile${opts.measured ? " measured" : ""}">` +
    `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${label}">` +
    `<path d="${area}" fill="#dbeafe"/>` +
    `<polyline points="${pts.join(" ")}" fill="none" stroke="#1d4ed8" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>` +
    `</svg>` +
    `<figcaption aria-hidden="true"><span>${height(eles[0])}</span><span>${distance(km)} · ↑ ${climb(up)}</span><span>${height(hi)}</span></figcaption>` +
    (opts.measured ? "" : `<button type="button" class="act" data-route-fit="1">Show route on map</button>`) +
    `</figure>`
  );
}
