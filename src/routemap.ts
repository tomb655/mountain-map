// A small printed map of a peak's estimated route (Mountain.route.line): OpenTopoMap tiles under the
// line, with the start and summit marked, a scale bar and north up. Print-only: its tiles are fetched
// when the route card is printed, not whenever a peak is opened.

type Pt = [number, number, number];
const W = 640;
const H = 340;
const TILE = 256;

const worldX = (lon: number, z: number) => ((lon + 180) / 360) * TILE * 2 ** z;
const worldY = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * TILE * 2 ** z;
};

/** The highest zoom (up to 15) at which the line, with a margin, fits the map. */
export function fitZoom(line: Pt[]): number {
  for (let z = 15; z > 3; z--) {
    const xs = line.map((p) => worldX(p[1], z));
    const ys = line.map((p) => worldY(p[0], z));
    if ((Math.max(...xs) - Math.min(...xs)) * 1.2 <= W && (Math.max(...ys) - Math.min(...ys)) * 1.2 <= H) return z;
  }
  return 4;
}

function niceMetres(m: number) {
  const steps = [100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000];
  return steps.reduce((best, s) => (s <= m ? s : best), steps[0]);
}

export function routeMapHtml(line: Pt[] | undefined): string {
  if (!line || line.length < 2) return "";
  const z = fitZoom(line);
  const xs = line.map((p) => worldX(p[1], z));
  const ys = line.map((p) => worldY(p[0], z));
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const left = cx - W / 2;
  const top = cy - H / 2;
  const n = 2 ** z;
  const tiles: string[] = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + W) / TILE); tx++)
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + H) / TILE); ty++) {
      if (ty < 0 || ty >= n) continue;
      const wx = ((tx % n) + n) % n;
      const s = "abc"[(tx + ty) % 3 < 0 ? 0 : (tx + ty) % 3];
      tiles.push(
        `<img alt="" data-src="https://${s}.tile.opentopomap.org/${z}/${wx}/${ty}.png" style="left:${(tx * TILE - left).toFixed(0)}px;top:${(ty * TILE - top).toFixed(0)}px" width="256" height="256" />`,
      );
    }
  const pts = xs.map((x, i) => `${(x - left).toFixed(1)},${(ys[i] - top).toFixed(1)}`);
  const lat = line[line.length - 1][0];
  const mPerPx = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / n;
  const bar = niceMetres(mPerPx * W * 0.25);
  const barPx = bar / mPerPx;
  const [sx, sy] = pts[0].split(",");
  const [ex, ey] = pts[pts.length - 1].split(",");
  return (
    `<figure class="route-map print-only" aria-hidden="true">` +
    `<div class="rm-box" style="width:${W}px;height:${H}px">${tiles.join("")}` +
    `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">` +
    `<polyline points="${pts.join(" ")}" fill="none" stroke="#fff" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<polyline points="${pts.join(" ")}" fill="none" stroke="#ea580c" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<circle cx="${sx}" cy="${sy}" r="6" fill="#ea580c" stroke="#fff" stroke-width="2"/>` +
    `<path d="M${ex} ${Number(ey) - 9} l8 14 h-16 z" fill="#111" stroke="#fff" stroke-width="1.5"/>` +
    `<g transform="translate(12 ${H - 16})"><rect x="-4" y="-14" width="${(barPx + 8).toFixed(0)}" height="22" fill="#fff" opacity=".85"/>` +
    `<path d="M0 0 h${barPx.toFixed(1)}" stroke="#111" stroke-width="3"/>` +
    `<text x="0" y="-4" font-size="11" fill="#111">${bar >= 1000 ? `${bar / 1000} km` : `${bar} m`}</text></g>` +
    `<g transform="translate(${W - 22} 24)"><path d="M0 -12 l6 16 l-6 -4 l-6 4 z" fill="#111"/><text x="0" y="16" font-size="11" text-anchor="middle" fill="#111">N</text></g>` +
    `</svg></div>` +
    `<figcaption>Estimated route: ● start, ▲ summit. Map © OpenStreetMap contributors, SRTM; style © OpenTopoMap (CC-BY-SA).</figcaption>` +
    `</figure>`
  );
}

/** Load the map's tiles, then resolve (after at most `ms`, so printing never hangs). */
export function fillRouteMap(root: ParentNode, ms = 5000): Promise<void> {
  const imgs = [...root.querySelectorAll<HTMLImageElement>(".route-map img[data-src]")];
  const loads = imgs.map(
    (img) =>
      new Promise<void>((resolve) => {
        if (img.src && img.complete) return resolve();
        img.onload = img.onerror = () => resolve();
        img.src = img.dataset.src!;
      }),
  );
  return Promise.race([Promise.all(loads).then(() => undefined), new Promise<void>((r) => setTimeout(r, ms))]);
}
