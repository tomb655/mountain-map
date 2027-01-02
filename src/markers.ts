// Peak markers on the map: one per peak that passes the filters, grouped into cluster bubbles (the
// plugin loads with the first country) whose ring shows the mix of difficulties inside.
import L from "leaflet";
import type { MarkerClusterGroup } from "leaflet.markercluster";
import { DIFFICULTIES, type Mountain } from "./types";
import { peakIcon, DIFFICULTY_NAME, DIFFICULTY_COLOUR } from "./icons";
import { isClimbed } from "./climbed";
import { hoverRow } from "./list";

interface MarkerDeps {
  showPeak: (m: Mountain) => void;
  markerLabel: (m: Mountain) => string;
}
let d: MarkerDeps;
export function initMarkers(deps: MarkerDeps) {
  d = deps;
}

/** The markers now on the map, by peak id. */
export const markerById = new Map<string, L.Marker>();

export type DiffKey = (typeof DIFFICULTIES)[number] | "none";
export const DIFF_KEYS: DiffKey[] = [...DIFFICULTIES, "none"];
const diffOfMarker = new WeakMap<L.Marker, DiffKey>();

/** Cluster bubble with a ring showing the mix of difficulties inside it, easiest first. */
function clusterIcon(c: { getChildCount(): number; getAllChildMarkers(): L.Marker[] }): L.DivIcon {
  const n = c.getChildCount();
  const counts = new Map<DiffKey, number>();
  for (const m of c.getAllChildMarkers()) {
    const d = diffOfMarker.get(m) ?? "none";
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  let acc = 0;
  const stops = DIFF_KEYS.filter((d) => counts.get(d)).map((d) => {
    const from = (acc / n) * 360;
    acc += counts.get(d)!;
    return `${DIFFICULTY_COLOUR[d]} ${from.toFixed(1)}deg ${((acc / n) * 360).toFixed(1)}deg`;
  });
  const size = n < 10 ? 34 : n < 100 ? 40 : 46;
  const mix = DIFF_KEYS.filter((d) => counts.get(d))
    .map((d) => `${counts.get(d)} ${d === "none" ? "not rated" : DIFFICULTY_NAME[d].toLowerCase()}`)
    .join(", ");
  return L.divIcon({
    html: `<div class="ring" style="background:conic-gradient(${stops.join(",")})" title="${n} peaks: ${mix}"><span>${n}</span></div>`,
    className: "peak-cluster",
    iconSize: [size, size],
  });
}

// The clustering plugin is loaded when the first country opens: the world map doesn't need it.
let cluster: MarkerClusterGroup | null = null;
// The plugin ships its own Leaflet typings, which don't line up with @types/leaflet; at runtime it is a normal layer.
let clusterLayerRef: L.Layer | null = null;
let clusterReady: Promise<void> | null = null;
export function ensureCluster(): Promise<void> {
  clusterReady ??= import("leaflet.markercluster").then(({ MarkerClusterGroup }) => {
    cluster = new MarkerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 40,
      disableClusteringAtZoom: 12,
      spiderfyOnMaxZoom: true,
      chunkedLoading: true,
      iconCreateFunction: clusterIcon as never,
    });
    clusterLayerRef = cluster as unknown as L.Layer;
  });
  return clusterReady;
}

/** The cluster group as a map layer, once the plugin has loaded. */
export const clusterLayer = () => clusterLayerRef;
export function zoomToShowMarker(marker: L.Marker) {
  cluster?.zoomToShowLayer(marker, () => undefined);
}

const isEstimated = (m: Mountain) => m.contentSource === "generated" || m.contentSource === "none";
const tooltipText = (m: Mountain) =>
  `${m.name} · ${m.heightM} m${isEstimated(m) ? " · estimated" : ""}${isClimbed(m.id) ? " · climbed" : ""}`;

/** Every marker made so far for the open country, shown or not, so a filter change only adds and removes. */
let markerPool = new Map<string, L.Marker>();
let poolIso: string | null = null;
/** Climbed state each pooled marker's icon was drawn with. */
const drawnClimbed = new WeakMap<L.Marker, boolean>();

function markerFor(m: Mountain): L.Marker {
  let marker = markerPool.get(m.id);
  if (marker) return marker;
  const climbed = isClimbed(m.id);
  marker = L.marker([m.lat, m.lon], { icon: peakIcon(m.difficulty, isEstimated(m), climbed), title: m.name, riseOnHover: true });
  drawnClimbed.set(marker, climbed);
  diffOfMarker.set(marker, m.difficulty ?? "none");
  marker.bindTooltip(tooltipText(m), { direction: "top", offset: [0, -14] });
  marker.on("click", (e: L.LeafletMouseEvent) => {
    // While measuring, a peak is a point on the line like anywhere else on the map.
    if (document.body.classList.contains("measuring")) return void document.dispatchEvent(new CustomEvent("mm:measure-point", { detail: (e.target as L.Marker).getLatLng() }));
    d.showPeak(m);
  });
  marker.on("mouseover", () => hoverRow(m.id));
  marker.on("mouseout", () => hoverRow(null));
  // Spoken name: the icon is re-created each time a cluster opens, so label it on every add.
  const mk = marker;
  mk.on("add", () => mk.getElement()?.setAttribute("aria-label", d.markerLabel(m)));
  markerPool.set(m.id, marker);
  return marker;
}

// A list row pointed at lights up its marker, or the cluster holding it.
let hotEl: HTMLElement | null = null;
document.addEventListener("mm:hover", (e) => {
  hotEl?.classList.remove("hot");
  hotEl = null;
  const id = (e as CustomEvent<string | null>).detail;
  const marker = id ? markerById.get(id) : undefined;
  if (!marker || !cluster) return;
  const shown = cluster.getVisibleParent(marker) as L.Marker | null;
  hotEl = (shown?.getElement() as HTMLElement | undefined) ?? null;
  hotEl?.classList.add("hot");
});

/** Show the markers that pass: only the difference from what is on the map is added or removed. */
export function syncMarkers(list: Mountain[], currentIso: string | null, passes: (m: Mountain) => boolean) {
  if (!cluster) return;
  if (poolIso !== currentIso) {
    cluster.clearLayers();
    markerById.clear();
    markerPool = new Map();
    poolIso = currentIso;
  }
  const wanted = new Map<string, Mountain>();
  for (const m of list) if (passes(m)) wanted.set(m.id, m);
  const remove: L.Marker[] = [];
  for (const [id, marker] of markerById) {
    if (!wanted.has(id)) {
      remove.push(marker);
      markerById.delete(id);
    }
  }
  const add: L.Marker[] = [];
  for (const [id, m] of wanted) {
    if (markerById.has(id)) continue;
    const marker = markerFor(m);
    markerById.set(id, marker);
    add.push(marker);
  }
  if (remove.length) cluster.removeLayers(remove);
  if (add.length) cluster.addLayers(add);
}


/** After a tick: redraw the icons (and tooltips) of markers whose climbed state changed. */
export function redrawClimbedIcons(list: Mountain[]) {
  for (const m of list) {
    const marker = markerPool.get(m.id);
    const climbed = isClimbed(m.id);
    if (!marker || drawnClimbed.get(marker) === climbed) continue;
    drawnClimbed.set(marker, climbed);
    marker.setIcon(peakIcon(m.difficulty, isEstimated(m), climbed));
    marker.setTooltipContent(tooltipText(m));
    marker.getElement()?.setAttribute("aria-label", d.markerLabel(m));
  }
}
