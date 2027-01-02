// Route lines: the open peak's estimated route, and zoomed right in, fainter lines for every peak in view.
import L from "leaflet";
import type { Mountain } from "./types";

interface RouteDeps {
  currentIso: () => string | null;
  currentPeak: () => Mountain | null;
  peaks: (iso: string) => Mountain[];
  passes: (m: Mountain) => boolean;
  /** Split country data keeps route lines in detail files. */
  hasDetails: (m: Mountain) => boolean;
  ensureDetails: (m: Mountain) => Promise<void>;
}
let d: RouteDeps;
let map: L.Map;
const routeLayer = L.layerGroup();
routeLayer.on("layeradd", (e) => (e.layer as L.Path).bringToFront?.());
const viewRoutes = L.layerGroup();

export function initRoutes(m: L.Map, deps: RouteDeps) {
  map = m;
  d = deps;
  routeLayer.addTo(map);
  viewRoutes.addTo(map);
  map.on("moveend zoomend", () => {
    clearTimeout(viewRoutesTimer);
    viewRoutesTimer = window.setTimeout(drawViewRoutes, 150);
  });
  document.addEventListener("mm:change", () => {
    clearTimeout(viewRoutesTimer);
    viewRoutesTimer = window.setTimeout(drawViewRoutes, 150);
  });
}

// The open peak's estimated route (Mountain.route.line), when the data has one.
let line: L.Polyline | null = null;
/** The open peak's route line, to fit the map to. */
export const routeLine = () => line;
export function drawRoute(m: Mountain | null) {
  routeLayer.clearLayers();
  line = null;
  const coords = m?.route?.line;
  if (!coords || coords.length < 2) return;
  const pts = coords.map(([lat, lon]) => [lat, lon] as L.LatLngTuple);
  L.polyline(pts, { color: "#fff", weight: 7, opacity: 0.9, interactive: false }).addTo(routeLayer); // casing, to stand out on any map colour
  line = L.polyline(pts, { color: "#ea580c", weight: 4, opacity: 1, interactive: false });
  line.addTo(routeLayer);
  L.circleMarker(pts[0], { radius: 6, color: "#fff", weight: 2, fillColor: "#ea580c", fillOpacity: 1, interactive: false }).addTo(routeLayer);
}
// Zoomed right in, the routes of every peak in view show as fainter lines (the open peak's stays on
// top). Split country data keeps lines in detail files: at most two missing files are fetched per move.
const ROUTES_ZOOM = 13;
let viewRoutesTimer = 0;
function drawViewRoutes() {
  viewRoutes.clearLayers();
  const iso = d.currentIso();
  if (!iso || map.getZoom() < ROUTES_ZOOM) return;
  const bounds = map.getBounds().pad(0.1);
  const inView = d.peaks(iso).filter((m) => d.passes(m) && bounds.contains([m.lat, m.lon])).slice(0, 60);
  const missing = new Set<string>();
  for (const m of inView) {
    if (m === d.currentPeak()) continue;
    if (!d.hasDetails(m)) {
      if (missing.size < 2 && !missing.has(String(m.detail))) {
        missing.add(String(m.detail));
        void d.ensureDetails(m).then(() => {
          clearTimeout(viewRoutesTimer);
          viewRoutesTimer = window.setTimeout(drawViewRoutes, 50);
        }, () => {});
      }
      continue;
    }
    const coords = m.route?.line;
    if (!coords || coords.length < 2) continue;
    const pts = coords.map(([lat, lon]) => [lat, lon] as L.LatLngTuple);
    L.polyline(pts, { color: "#fff", weight: 5, opacity: 0.7, interactive: false }).addTo(viewRoutes);
    L.polyline(pts, { color: "#ea580c", weight: 2.5, opacity: 0.75, dashArray: "5 5", interactive: false, className: "view-route" }).addTo(viewRoutes);
  }
  routeLayer.eachLayer((l) => (l as L.Path).bringToFront?.());
}
