import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { MarkerClusterGroup } from "leaflet.markercluster";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import "./style.css";
import countryConfigs from "../data/countries.json";
import { DIFFICULTIES, type CountryConfig, type Mountain } from "./types";
import { peakIcon, peakSvg, DIFFICULTY_DOTS, DIFFICULTY_LABEL, DIFFICULTY_NAME, DIFFICULTY_COLOUR } from "./icons";
import { initFilters, passes, setCountry, resetFilters, closeFilters, toParams, fromParams } from "./filters";
import { openPanel, closePanel, setPanelHandlers } from "./panel";
import { parseHash, buildHash, shareUrlFor, adoptPathRoute, type Route } from "./router";
import { fillQr } from "./qr";
import { fillRouteMap } from "./routemap";
import { renderClimbs, climbsPicture, type ClimbsView } from "./climbs";
import { tripEntries, inTrip, toggleTrip, removeFromTrip, moveInTrip, moveTripTo, setTripDay, clearTrip, setTrip, entriesFor, tripHash, renderTrip, type TripEntry } from "./trip";
import { weatherGood, loadWeather } from "./weather";
import { initList, setListData, refreshList, setActive, orderedPeaks, focusNearest, showNearest, hoverRow } from "./list";
import { countryFor } from "./nearme";
import { esc, normalise, distanceKm, miniPhoto, downloadFile, ruleText, readIndex, searchRank } from "./util";
import { forecastSection, loadForecast } from "./forecast";
import { areaOf, AREA_ORDER } from "./continents";
import { height, distance } from "./units";
import { initI18n } from "./i18n";
import "./side";
import "./quick";
import { fillHome, getHome } from "./settings";
import { isClimbed, climbedEntry, setClimbed, setClimbedDate, setClimbedNote, type NoteField, climbedCount, climbedInCountry, climbedEntries, totalClimbed, getClimbedFilter } from "./climbed";

initI18n(); // before anything draws: swaps interface text when German, French or Italian is chosen

const configs = countryConfigs as CountryConfig[];
/** Offline, and the countries saved on this device (see setOffline below). */
let offline = !navigator.onLine;
let savedIsos = new Set<string>();
const configByIso = new Map(configs.map((c) => [c.iso, c]));

// ---------- Map ----------
const WORLD_CENTER: L.LatLngTuple = [25, 10];
const WORLD_ZOOM = 2;

const map = L.map("map", {
  center: WORLD_CENTER,
  zoom: WORLD_ZOOM,
  minZoom: 2,
  maxZoom: 17,
  maxBounds: [[-85, -200], [85, 200]],
  maxBoundsViscosity: 0.8,
  zoomControl: false,
});
L.control.zoom({ position: "bottomleft" }).addTo(map);

const topoLayer = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
  subdomains: "abc",
  crossOrigin: true, // so the offline cache can keep tiles you've viewed (the server allows it)
  maxZoom: 17,
  noWrap: true,
  attribution:
    'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, ' +
    '<a href="http://viewfinderpanoramas.org">SRTM</a> | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> ' +
    '(<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>)',
});
// Satellite: Sentinel-2 cloudless by EOX (free, no key; 10 m per pixel, so sharp to about zoom 14).
const satLayer = L.tileLayer("https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/g/{z}/{y}/{x}.jpg", {
  crossOrigin: true,
  maxNativeZoom: 15,
  maxZoom: 17,
  noWrap: true,
  attribution:
    'Satellite: <a href="https://s2maps.eu">Sentinel-2 cloudless</a> by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2021, ' +
    '<a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a>)',
});
map.attributionControl.addAttribution(
  'Borders: <a href="https://www.naturalearthdata.com">Natural Earth</a> | ' +
    'UK and Irish hills: <a href="https://www.hills-database.co.uk">DoBIH</a> (CC BY 4.0) | ' +
    'Alpine prominence: <a href="https://registry.opendata.aws/copernicus-dem/">Copernicus DEM</a> (&copy; DLR, Airbus; EU/ESA) | ' +
    'Route grades: <a href="https://www.camptocamp.org">Camptocamp</a> (CC BY-SA)',
);
const BASE_KEY = "mountain-map-base-v1";
let satellite = localStorage.getItem(BASE_KEY) === "satellite";
(satellite ? satLayer : topoLayer).addTo(map);
const BaseToggle = L.Control.extend({
  onAdd() {
    const b = L.DomUtil.create("button", "base-toggle") as HTMLButtonElement;
    b.type = "button";
    b.id = "base-toggle";
    const label = () => {
      b.textContent = satellite ? "Map view" : "Satellite view";
      b.setAttribute("aria-label", satellite ? "Switch to the topographic map" : "Switch to satellite imagery");
    };
    label();
    L.DomEvent.disableClickPropagation(b);
    b.addEventListener("click", () => {
      satellite = !satellite;
      map.removeLayer(satellite ? topoLayer : satLayer);
      (satellite ? satLayer : topoLayer).addTo(map);
      document.body.classList.toggle("satellite", satellite);
      localStorage.setItem(BASE_KEY, satellite ? "satellite" : "map");
      label();
    });
    return b;
  },
});
new BaseToggle({ position: "bottomleft" }).addTo(map);

// Light and dark: the saved choice, else the device's (index.html sets it before the page draws).
const THEME_KEY = "mountain-map-theme-v1";
const ThemeToggle = L.Control.extend({
  onAdd() {
    const b = L.DomUtil.create("button", "theme-toggle") as HTMLButtonElement;
    b.type = "button";
    b.id = "theme-toggle";
    const label = () => {
      const dark = document.documentElement.dataset.theme === "dark";
      // A toggle keeps one name; its pressed state says whether dark is on.
      b.setAttribute("aria-label", "Dark mode");
      b.title = dark ? "Dark mode is on (D)" : "Dark mode (D)";
      b.setAttribute("aria-pressed", String(dark));
    };
    label();
    L.DomEvent.disableClickPropagation(b);
    b.addEventListener("click", () => {
      const dark = document.documentElement.dataset.theme !== "dark";
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      try {
        localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
      } catch {
        /* private mode */
      }
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#151f29" : "#1c2733");
      label();
    });
    return b;
  },
});
new ThemeToggle({ position: "bottomleft" }).addTo(map);

// Tablets: the map credits fold behind a small button, so they don't run under the country card.
const CreditsToggle = L.Control.extend({
  onAdd() {
    const b = L.DomUtil.create("button", "credits-toggle") as HTMLButtonElement;
    b.type = "button";
    b.id = "credits-toggle";
    b.setAttribute("aria-expanded", "false");
    b.setAttribute("aria-controls", "map-credits");
    b.innerHTML = `<span aria-hidden="true">ⓘ </span>Map credits`;
    L.DomEvent.disableClickPropagation(b);
    b.addEventListener("click", () => {
      const open = !document.body.classList.contains("credits-open");
      document.body.classList.toggle("credits-open", open);
      b.setAttribute("aria-expanded", String(open));
    });
    return b;
  },
});
new CreditsToggle({ position: "bottomright" }).addTo(map);
map.attributionControl.getContainer()!.id = "map-credits";
document.body.classList.toggle("satellite", satellite);

// ---------- State ----------
let currentIso: string | null = null;
let currentPeak: Mountain | null = null;
const mountainsByIso = new Map<string, Mountain[]>();
const markerById = new Map<string, L.Marker>();
// Markers and cluster bubbles stay out of the Tab order: with hundreds on screen, Tab would step through
// them in no useful order. The list is the keyboard route; Enter on the map jumps into it (see below).
L.Marker.prototype.options.keyboard = false;

type DiffKey = (typeof DIFFICULTIES)[number] | "none";
const DIFF_KEYS: DiffKey[] = [...DIFFICULTIES, "none"];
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
let clusterLayer: L.Layer | null = null;
let clusterReady: Promise<void> | null = null;
function ensureCluster(): Promise<void> {
  clusterReady ??= import("leaflet.markercluster").then(({ MarkerClusterGroup }) => {
    cluster = new MarkerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 40,
      disableClusteringAtZoom: 12,
      spiderfyOnMaxZoom: true,
      chunkedLoading: true,
      iconCreateFunction: clusterIcon as never,
    });
    clusterLayer = cluster as unknown as L.Layer;
  });
  return clusterReady;
}

// ---------- Countries layer ----------
const hasData = (iso: string) => configByIso.has(iso);

function baseStyle(feature?: GeoJSON.Feature): L.PathOptions {
  const iso = feature?.properties?.iso as string;
  if (currentIso) {
    // Zoomed in: show the selected country as an outline only, fade the rest.
    if (iso === currentIso) return { color: "#1d4ed8", weight: 2, fillOpacity: 0, opacity: 0.9 };
    return { color: "#6b7280", weight: 0.6, fillColor: "#e5e7eb", fillOpacity: 0.55, opacity: 0.6 };
  }
  if (hasData(iso) && offline && !savedIsos.has(iso)) return { color: "#64748b", weight: 0.8, fillColor: "#94a3b8", fillOpacity: 0.35, opacity: 0.7, dashArray: "3 3" };
  return hasData(iso)
    ? { color: "#1e3a8a", weight: 1.2, fillColor: "#2563eb", fillOpacity: 0.45, opacity: 0.9 }
    : { color: "#6b7280", weight: 0.6, fillColor: "#e5e7eb", fillOpacity: 0.78, opacity: 0.8 };
}

function hoverStyle(iso: string): L.PathOptions {
  if (currentIso === iso) return {};
  return hasData(iso)
    ? { weight: 2.5, color: "#1e3a8a", fillColor: "#3b82f6", fillOpacity: 0.55 }
    : { weight: 2, color: "#1f2937", fillColor: "#cbd5e1", fillOpacity: 0.9 };
}

let countriesLayer: L.GeoJSON | null = null;

async function loadCountries() {
  // The light copy of the outlines (deploy/simplify-geo.mjs): the world map waits for this file.
  const res = await fetch(`${import.meta.env.BASE_URL}geo/countries.web.geojson`);
  const geo = (await res.json()) as GeoJSON.FeatureCollection;
  countriesLayer = L.geoJSON(geo, {
    style: baseStyle,
    onEachFeature: (feature, layer) => {
      const iso = feature.properties?.iso as string;
      const name = feature.properties?.name as string;
      layer.bindTooltip(hasData(iso) ? name : `${name} (coming soon)`, { sticky: true, direction: "top", className: "country-tip" });
      layer.on({
        mouseover: (e) => {
          (e.target as L.Path).setStyle(hoverStyle(iso));
          if (!currentIso) (e.target as L.Path).bringToFront();
        },
        mouseout: (e) => countriesLayer?.resetStyle(e.target as L.Path),
        click: (e) => {
          if (currentIso === iso) return; // clicks inside the open country go to the map/markers
          if (!hasData(iso)) {
            L.popup({ className: "coming-soon" })
              .setLatLng(e.latlng)
              .setContent(`<strong>${esc(name)}</strong><br>Coming soon: no mountain data for this country yet.`)
              .openOn(map);
            return;
          }
          void enterCountry(iso, (layer as L.Polygon).getBounds()).then(() => syncUrl("push"));
        },
      });
    },
  }).addTo(map);
}

/**
 * The world view: fit the countries that have data, beside the country card. Countries spanning more
 * than 60° of longitude (Russia, whose data covers only the Caucasus) are left out of the fit.
 */
function worldView(animate: boolean) {
  let b: L.LatLngBounds | null = null;
  countriesLayer?.eachLayer((l) => {
    const iso = (l as L.GeoJSON & { feature?: GeoJSON.Feature }).feature?.properties?.iso as string;
    if (!hasData(iso)) return;
    const lb = (l as L.Polygon).getBounds();
    if (lb.getEast() - lb.getWest() > 60) return;
    b = b ? b.extend(lb) : L.latLngBounds(lb.getSouthWest(), lb.getNorthEast());
  });
  if (!b) return map.flyTo(WORLD_CENTER, WORLD_ZOOM, { duration: 0.8 });
  const card = document.getElementById("countries")!;
  const cardW = card.offsetWidth && !card.classList.contains("collapsed") && window.innerWidth > 720 ? card.offsetWidth + 24 : 0;
  const opts = { paddingTopLeft: L.point(cardW + 16, 70), paddingBottomRight: L.point(16, 40), maxZoom: 5 };
  if (animate) map.flyToBounds(b, { ...opts, duration: 0.8 });
  else map.fitBounds(b, opts);
}

// ---------- Country view ----------
function attributionFor(id: string) {
  return configByIso.get(id.split("-")[0])?.attribution;
}

async function loadMountains(iso: string): Promise<Mountain[]> {
  const cached = mountainsByIso.get(iso);
  if (cached) return cached;
  const name = configByIso.get(iso)?.name ?? iso;
  setStatus(`Loading ${name}…`);
  document.body.classList.add("loading");
  let list: Mountain[];
  try {
    const split = configByIso.get(iso)?.split === true;
    const res = await fetch(`${import.meta.env.BASE_URL}data/${iso}${split ? ".lite" : ""}.json`);
    if (!res.ok) throw new Error(`No data file for ${iso}`);
    list = (await readWithProgress(res, (got, total) => {
      const mb = (x: number) => (x / 1e6).toFixed(1);
      setStatus(total ? `Loading ${name}… ${Math.round((got / total) * 100)}%` : `Loading ${name}… ${mb(got)} MB`);
    })) as Mountain[];
  } catch (err) {
    setStatus(`Couldn't load ${name}. Check your connection and try again.`);
    throw err;
  } finally {
    document.body.classList.remove("loading");
  }
  mountainsByIso.set(iso, list);
  return list;
}

/** Read a JSON response, reporting bytes as they arrive (total only when the size is known and not compressed). */
async function readWithProgress(res: Response, onProgress: (got: number, total: number) => void): Promise<unknown> {
  if (!res.body) return res.json();
  const len = Number(res.headers.get("content-length"));
  const total = len && !res.headers.get("content-encoding") ? len : 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  let last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    if (performance.now() - last > 120) {
      last = performance.now();
      onProgress(got, total);
    }
  }
  const all = new Uint8Array(got);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return JSON.parse(new TextDecoder().decode(all));
}

function boundsFor(iso: string): L.LatLngBounds | null {
  let b: L.LatLngBounds | null = null;
  countriesLayer?.eachLayer((l) => {
    const f = (l as L.GeoJSON & { feature?: GeoJSON.Feature }).feature;
    if (f?.properties?.iso === iso) b = (l as L.Polygon).getBounds();
  });
  return b;
}

async function enterCountry(iso: string, bounds?: L.LatLngBounds | null, opts: { fit?: boolean } = { fit: true }) {
  map.closePopup();
  const [list] = await Promise.all([loadMountains(iso), ensureCluster()]);
  if (currentIso !== iso) hidePeak({ sync: false });
  currentIso = iso;
  countriesLayer?.setStyle(baseStyle);
  // Fit to the peaks themselves: Russia's data covers only the Caucasus, and most countries' mountains
  // fill only part of the country. Fall back to the country outline if there are no peaks.
  const peaks = list.length ? L.latLngBounds(list.map((m) => [m.lat, m.lon] as L.LatLngTuple)) : null;
  const b = peaks ?? bounds ?? boundsFor(iso);
  if (opts.fit !== false && b) map.fitBounds(b, { ...viewPadding(), maxZoom: 11 });
  setCountry(list);
  renderMarkers(list);
  setListData(list);
  if (clusterLayer && !map.hasLayer(clusterLayer)) map.addLayer(clusterLayer);
  document.body.classList.add("in-country");
  updateTitle();
  renderStatus();
  changed();
}

function backToWorld() {
  hidePeak({ sync: false });
  closeFilters();
  currentIso = null;
  if (clusterLayer) map.removeLayer(clusterLayer);
  countriesLayer?.setStyle(baseStyle);
  document.body.classList.remove("in-country");
  worldView(true);
  updateTitle();
  setStatus("Click a highlighted country to explore its mountains.");
  renderCountries();
  syncUrl("push");
  changed();
}

/** Tell optional parts (review mode) that the country or open peak changed. */
function changed() {
  document.dispatchEvent(new Event("mm:change"));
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
  marker.on("click", () => showPeak(m, { focus: true }));
  marker.on("mouseover", () => hoverRow(m.id));
  marker.on("mouseout", () => hoverRow(null));
  // Spoken name: the icon is re-created each time a cluster opens, so label it on every add.
  const mk = marker;
  mk.on("add", () => mk.getElement()?.setAttribute("aria-label", markerLabel(m)));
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

/** Show the markers that pass the filters: only the difference from what is on the map is added or removed. */
function renderMarkers(list: Mountain[]) {
  if (!cluster) return renderStatus();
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
  renderStatus();
}

// ---------- Controls ----------
const backBtn = document.getElementById("back") as HTMLButtonElement;
backBtn.addEventListener("click", backToWorld);

initFilters(() => {
  if (currentIso) renderMarkers(mountainsByIso.get(currentIso) ?? []);
  if (currentIso && !applyingRoute) {
    const all = mountainsByIso.get(currentIso) ?? [];
    announce(`${n(all.filter(passes).length)} of ${n(all.length)} peaks shown`);
  }
  refreshList();
  syncUrl("replace");
});

// Search. Uses data/index.json (one small row per peak, all countries) when the data build provides
// it; otherwise searches country names plus the countries already opened, rather than downloading
// every country's full data.
const searchInput = document.getElementById("search") as HTMLInputElement;
const results = document.getElementById("search-results") as HTMLUListElement;
results.addEventListener("error", (e) => (e.target as HTMLElement).closest?.(".mini-photo")?.remove(), true);
let activeIndex = -1;

interface IndexRow {
  id: string;
  name: string;
  region?: string;
  iso: string;
  heightM: number;
  heightFt?: number;
  difficulty?: Mountain["difficulty"];
  photo?: Mountain["photo"];
}
let peakIndex: IndexRow[] | null = null;
let indexTried = false;
const normCache = new Map<string, string>();
const norm = (s: string) => {
  let v = normCache.get(s);
  if (v === undefined) normCache.set(s, (v = normalise(s)));
  return v;
};

async function ensureSearchIndex() {
  if (indexTried) return;
  indexTried = true;
  // The compact index (index.v2.json: columns and rows) if the data has it, else the original list of objects.
  for (const file of ["index.v2.json", "index.json"]) {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}data/${file}`);
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok || !type.includes("json")) continue;
      const rows = readIndex(await res.json());
      if (rows.length) {
        peakIndex = rows;
        return;
      }
    } catch {
      /* try the next, or fall back to loaded countries */
    }
  }
}

function peakRows(): IndexRow[] {
  if (peakIndex) return peakIndex;
  const rows: IndexRow[] = [];
  for (const [iso, list] of mountainsByIso) for (const m of list) rows.push({ ...m, iso });
  return rows;
}

type Hit = { kind: "country"; iso: string; name: string } | { kind: "peak"; row: IndexRow };

function updateResults() {
  const q = normalise(searchInput.value);
  results.innerHTML = "";
  activeIndex = -1;
  searchInput.removeAttribute("aria-activedescendant");
  const recent = !q ? recentPeaks() : [];
  if (q.length < 2 && !recent.length) {
    showResults(false);
    return;
  }
  let hits: Hit[];
  if (recent.length) {
    hits = recent.map((row) => ({ kind: "peak", row }));
  } else {
    // Best matches first (see searchRank), then the highest.
    const countries: Hit[] = configs
      .map((c) => ({ c, r: searchRank(norm(c.name), q) }))
      .filter((x) => x.r !== null && x.r < 4)
      .sort((a, b) => a.r! - b.r!)
      .slice(0, 3)
      .map(({ c }) => ({ kind: "country", iso: c.iso, name: c.name }));
    const scored: { row: IndexRow; r: number }[] = [];
    for (const row of peakRows()) {
      const r = searchRank(norm(row.name), q);
      if (r !== null) scored.push({ row, r });
    }
    // Near-misses only when nothing matches properly.
    const strong = scored.filter((x) => x.r < 4);
    const peaks: Hit[] = (strong.length ? strong : scored)
      .sort((a, b) => a.r - b.r || b.row.heightM - a.row.heightM)
      .slice(0, 12 - countries.length)
      .map(({ row }) => ({ kind: "peak", row }));
    hits = [...countries, ...peaks];
    if (!strong.length && peaks.length) {
      const li = document.createElement("li");
      li.className = "empty note";
      li.textContent = "No exact match. Did you mean:";
      results.appendChild(li);
    }
  }
  if (recent.length) {
    const li = document.createElement("li");
    li.className = "recent-head";
    li.setAttribute("role", "presentation");
    li.innerHTML = `<span>Recent</span><button type="button" class="recent-clear">Clear</button>`;
    li.querySelector("button")!.addEventListener("mousedown", (e) => {
      e.preventDefault();
      saveRecent([]);
      updateResults();
    });
    results.appendChild(li);
  }
  if (!hits.length) {
    results.innerHTML = `<li class="empty">No mountains or countries match “${esc(searchInput.value)}”</li>`;
  }
  hits.forEach((h, i) => {
    const li = document.createElement("li");
    li.setAttribute("role", "option");
    li.id = `search-opt-${i}`;
    if (h.kind === "country") {
      const c = configByIso.get(h.iso)!;
      li.innerHTML =
        `<span class="cty" aria-hidden="true">⛰</span>` +
        `<span class="name">${esc(h.name)}<span class="sr-only">, </span><span class="where">Country: ${esc(ruleText(c))}</span></span>`;
    } else {
      const m = h.row;
      const country = configByIso.get(m.iso)?.name ?? m.iso;
      li.innerHTML =
        `<span class="dot ${m.difficulty ?? "none"}" aria-hidden="true"></span>` +
        miniPhoto(m.photo ?? mountainsByIso.get(m.iso)?.find((x) => x.id === m.id)?.photo) +
        `<span class="name">${esc(m.name)}<span class="sr-only">, </span><span class="where">${esc(m.region ? `${m.region}, ${country}` : country)}</span></span>` +
        `<span class="sr-only">, </span><span class="meta">${height(m.heightM, m.heightFt)}<span class="sr-only">, </span><span class="df">${m.difficulty ? DIFFICULTY_NAME[m.difficulty] : "Not rated"}</span></span>`;
    }
    li.addEventListener("mousedown", (e) => {
      e.preventDefault();
      void selectHit(h);
    });
    results.appendChild(li);
  });
  if (!peakIndex && !recent.length) {
    const opened = mountainsByIso.size;
    const li = document.createElement("li");
    li.className = "empty note";
    li.textContent = opened
      ? `Searching peaks in the ${opened === 1 ? "country" : `${opened} countries`} you've opened, and all country names.`
      : "Searching country names. Open a country to search its peaks by name.";
    results.appendChild(li);
  }
  showResults(true);
}

async function selectHit(h: Hit) {
  showResults(false);
  searchInput.blur();
  if (h.kind === "country") {
    searchInput.value = "";
    if (currentIso !== h.iso) await enterCountry(h.iso);
    syncUrl("push");
    return;
  }
  searchInput.value = h.row.name;
  addRecent(h.row);
  const list = await loadMountains(h.row.iso);
  const m = list.find((x) => x.id === h.row.id);
  if (!m) return flashStatus(`Couldn't find ${h.row.name} in the ${configByIso.get(h.row.iso)?.name ?? ""} data.`);
  if (currentIso !== h.row.iso) await enterCountry(h.row.iso, null, { fit: false });
  focusPeak(m, { focus: true });
  syncUrl("push");
}

// The last few peaks picked from search, shown when the empty search box is focused.
const RECENT_KEY = "mountain-map-recent-v1";
function recentPeaks(): IndexRow[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((r) => r && typeof r.id === "string" && typeof r.name === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}
function saveRecent(rows: IndexRow[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(rows));
  } catch {
    /* private mode */
  }
}
function addRecent(r: IndexRow) {
  const { id, name, region, iso, heightM, heightFt, difficulty, photo } = r;
  saveRecent([{ id, name, region, iso, heightM, heightFt, difficulty, photo }, ...recentPeaks().filter((x) => x.id !== id)].slice(0, 5));
}

function showResults(on: boolean) {
  results.hidden = !on;
  searchInput.setAttribute("aria-expanded", String(on));
  if (!on) searchInput.removeAttribute("aria-activedescendant");
}

/** Fly to a peak and open its panel, clearing the filters if they hide it. */
function focusPeak(m: Mountain, opts: { focus?: boolean } = {}) {
  if (!passes(m)) {
    resetFilters();
    flashStatus(`Filters cleared to show ${m.name}.`);
  }
  showPeak(m, { push: false, focus: opts.focus });
  flyToVisible(L.latLng(m.lat, m.lon), Math.max(map.getZoom(), 13));
  const marker = markerById.get(m.id);
  map.once("moveend", () => {
    if (marker) cluster?.zoomToShowLayer(marker, () => undefined);
  });
}

// ---------- Framing the map around the list and panel ----------
const isPhone = () => window.matchMedia("(max-width: 720px)").matches;
const panelEl = document.getElementById("panel")!;
const listEl = document.getElementById("list")!;

// Phone only: the map/satellite switch floats at the top right of the part of the map that shows, just
// below the toolbar (and the country card when it is at the top), and hides when a sheet leaves no room.
// Desktop keeps it at the bottom left, placed by Leaflet.
function placeBaseToggle() {
  const b = document.getElementById("base-toggle");
  if (!b) return;
  if (!isPhone()) {
    for (const el of [b, document.getElementById("theme-toggle")]) {
      if (!el) continue;
      el.style.top = "";
      el.style.visibility = "";
    }
    return;
  }
  const bottomOf = (el: Element | null) => (el && (el as HTMLElement).offsetWidth ? el.getBoundingClientRect().bottom : 0);
  const status = document.getElementById("status");
  const statusBox = status?.getBoundingClientRect();
  const statusOnTop = statusBox && statusBox.height && statusBox.top < window.innerHeight / 2;
  const top = Math.max(bottomOf(document.getElementById("toolbar")), statusOnTop ? statusBox.bottom : 0) + 10;
  // The highest top edge of anything covering the lower part of the screen (sheets, the bottom card).
  let floor = window.innerHeight;
  for (const el of [panelEl, listEl, document.getElementById("trip"), statusOnTop ? null : status]) {
    if (!el || !(el as HTMLElement).offsetWidth) continue;
    const r = el.getBoundingClientRect();
    if (r.top < window.innerHeight && r.bottom > 0) floor = Math.min(floor, r.top);
  }
  b.style.top = `${Math.round(top)}px`;
  b.style.visibility = floor - top >= 52 ? "" : "hidden";
  // The light/dark switch goes just below it, when there is room for both.
  const t = document.getElementById("theme-toggle");
  if (t) {
    t.style.top = `${Math.round(top + 52)}px`;
    t.style.visibility = floor - top >= 104 ? "" : "hidden";
  }
}
{
  let queued = false;
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      placeBaseToggle();
    });
  };
  const watched = ["toolbar", "status", "panel", "list", "trip"].map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
  const ro = new ResizeObserver(queue);
  const mo = new MutationObserver(queue);
  for (const el of watched) {
    ro.observe(el);
    mo.observe(el, { attributes: true, attributeFilter: ["class", "hidden", "style"] });
  }
  document.addEventListener("transitionend", queue);
  window.addEventListener("resize", queue);
  queue();
}

/** Space taken by the toolbar, list and panel, so fits and flights land in the part of the map you can see. */
function viewPadding(): { paddingTopLeft: L.PointTuple; paddingBottomRight: L.PointTuple } {
  // offsetWidth, not .hidden: on tablets CSS hides the list while a peak is open.
  const listOpen = listEl.offsetWidth > 0 && currentIso !== null;
  const panelOpen = panelEl.classList.contains("open");
  if (isPhone()) {
    const top = (document.getElementById("toolbar")?.offsetHeight ?? 0) + 24 + statusEl.offsetHeight + 8;
    const tripH = document.getElementById("trip")?.offsetHeight ?? 0;
    const sheet = Math.max(panelOpen ? panelEl.offsetHeight : 0, listOpen ? listEl.offsetHeight : 0, tripH);
    return { paddingTopLeft: [16, top], paddingBottomRight: [16, (sheet || 40) + 16] };
  }
  // Desktop: the sidebar sits beside the map, not over it; the quick filters are along the top and
  // the controls and country card along the bottom.
  const quick = document.getElementById("quick");
  const top = (quick && !quick.hidden ? quick.offsetHeight + 12 : 0) + 24;
  return { paddingTopLeft: [24, top], paddingBottomRight: [24, statusEl.offsetHeight + 40] };
}

function flyToVisible(target: L.LatLng, zoom: number) {
  const { paddingTopLeft: [l, t], paddingBottomRight: [r, b] } = viewPadding();
  const p = map.project(target, zoom).add([(r - l) / 2, (b - t) / 2]);
  map.flyTo(map.unproject(p, zoom), zoom, { duration: 1 });
}

function zoomToResults() {
  const list = (currentIso && mountainsByIso.get(currentIso)?.filter(passes)) || [];
  if (!list.length) return;
  const b = L.latLngBounds(list.map((m) => [m.lat, m.lon] as L.LatLngTuple));
  map.fitBounds(b, { ...viewPadding(), maxZoom: 13 });
}

initList({
  onSelect: (m) => {
    focusPeak(m, { focus: true });
    syncUrl("push");
  },
  getBounds: () => (currentIso ? map.getBounds() : null),
  extraRow: (m) => (isClimbed(m.id) ? `<span class="tick" title="Climbed" aria-hidden="true">✓</span><span class="sr-only">, climbed</span>` : ""),
  onRange: (peaks) => map.fitBounds(L.latLngBounds(peaks.map((m) => [m.lat, m.lon] as L.LatLngTuple)), { ...viewPadding(), maxZoom: 12 }),
});
map.on("moveend", () => {
  if (currentIso) refreshList();
});

// ---------- Peak panel + URL ----------
// ---------- Split data: full records are fetched in chunks when a peak opens ----------
const detailChunks = new Map<string, Promise<void>>();
const hasDetails = (m: Mountain) => typeof m.detail !== "number" || detailsLoaded.has(m);
const detailsLoaded = new WeakSet<Mountain>();

/** Fetch the chunk holding this peak's full record and merge it into the peaks already loaded. */
function ensureDetails(m: Mountain): Promise<void> {
  if (hasDetails(m)) return Promise.resolve();
  const iso = m.id.split("-")[0];
  const key = `${iso}-${m.detail}`;
  let p = detailChunks.get(key);
  if (!p) {
    p = (async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}data/${iso}.details-${m.detail}.json`);
      if (!res.ok) throw new Error(`No details file ${key}`);
      const full = (await res.json()) as Record<string, Mountain>;
      for (const peak of mountainsByIso.get(iso) ?? []) {
        const f = full[peak.id];
        if (f) {
          Object.assign(peak, f);
          detailsLoaded.add(peak);
        }
      }
    })();
    p.catch(() => detailChunks.delete(key)); // let a later click retry
    detailChunks.set(key, p);
  }
  return p;
}

function showPeak(m: Mountain, opts: { push?: boolean; focus?: boolean; keepScroll?: boolean } = {}) {
  if (!hasDetails(m)) {
    currentPeak = m;
    setActive(m.id);
    setStatus(`Loading ${m.name}…`);
    ensureDetails(m).then(
      () => {
        renderStatus();
        if (currentPeak === m) showPeak(m, { ...opts, push: false });
      },
      () => flashStatus(`Couldn't load the details for ${m.name}. Check your connection and try again.`),
    );
    if (opts.push !== false) syncUrl("push");
    changed();
    return;
  }
  currentPeak = m;
  setActive(m.id);
  const order = orderedPeaks();
  const index = order.findIndex((x) => x.id === m.id);
  openPanel(
    m,
    {
      attribution: attributionFor(m.id),
      position: index >= 0 ? { index, total: order.length } : undefined,
      shareUrl: shareUrlFor({ iso: currentIso, peakId: m.id, params: toParams() }),
      reportUrl: reportUrlFor(m),
      headerExtra: `<div class="peak-tools">${climbedControl(m)}${tripControl(m)}</div>`,
      extraSection: forecastSection(m) + nearbySection(m),
    },
    { focus: opts.focus, keepScroll: opts.keepScroll },
  );
  loadForecast(m, m.links?.find((l) => /forecast|weather/i.test(l.label))?.url);
  void fillQr(panelEl);
  drawRoute(m);
  updateTitle();
  if (opts.push !== false) syncUrl("push");
  changed();
}

/** A GitHub issue form with this peak filled in (.github/ISSUE_TEMPLATE/peak-problem.yml). */
function reportUrlFor(m: Mountain): string {
  const q = new URLSearchParams({
    template: "peak-problem.yml",
    title: `Peak: ${m.name}`,
    peak: `${m.name} (${m.id}) ${shareUrlFor({ iso: currentIso, peakId: m.id, params: new URLSearchParams() })}`,
  });
  return `https://github.com/tomb655/mountain-map/issues/new?${q}`;
}

/** The closest summits in any loaded country, to link peaks into a day or find an easier neighbour. */
function nearbySection(m: Mountain): string {
  const near: { p: Mountain; km: number }[] = [];
  for (const list of mountainsByIso.values())
    for (const p of list) {
      if (p.id === m.id || Math.abs(p.lat - m.lat) > 0.3 || Math.abs(p.lon - m.lon) > 0.5) continue;
      near.push({ p, km: distanceKm(m, p) });
    }
  near.sort((a, b) => a.km - b.km);
  const top = near.slice(0, 5);
  if (!top.length) return "";
  return (
    `<section><h3>Nearby peaks</h3><ul class="nearby">` +
    top
      .map(({ p, km }) => {
        const d = p.difficulty ?? "none";
        const est = p.contentSource === "generated" || p.contentSource === "none";
        return (
          `<li><button type="button" data-goto="${esc(p.id)}">` +
          `<span class="swatch ${d}${est ? " est-swatch" : ""}" aria-hidden="true"></span>` +
          `<span class="nm">${esc(p.name)}<span class="sr-only">, </span><span class="df">${p.difficulty ? DIFFICULTY_NAME[p.difficulty] : "Not rated"}${isClimbed(p.id) ? ", climbed" : ""}</span></span>` +
          `<span class="sr-only">, </span><span class="ht">${height(p.heightM, p.heightFt)}<span class="sr-only">, </span><span class="df">${distance(km)} away</span></span>` +
          `</button></li>`
        );
      })
      .join("") +
    `</ul></section>`
  );
}

document.getElementById("panel-body")!.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-goto]");
  if (!b) return;
  for (const [iso, list] of mountainsByIso) {
    const p = list.find((x) => x.id === b.dataset.goto);
    if (!p) continue;
    void (async () => {
      if (currentIso !== iso) await enterCountry(iso, null, { fit: false });
      focusPeak(p, { focus: true });
      syncUrl("push");
    })();
    return;
  }
});

function climbedControl(m: Mountain): string {
  const e = climbedEntry(m.id);
  const today = new Date().toISOString().slice(0, 10);
  return (
    `<div class="climbed">` +
    `<button type="button" id="climb-toggle" aria-pressed="${!!e}">${e ? "✓ Climbed" : "Mark as climbed"}</button>` +
    (e
      ? `<label>on <input type="date" id="climb-date" value="${esc(e.date ?? "")}" max="${today}" aria-label="Date climbed (optional)" /></label>`
      : "") +
    `</div>` +
    (e
      ? `<details class="climb-notes"${e.with || e.route || e.note ? " open" : ""}><summary>Your notes</summary>` +
        `<label>With <input type="text" data-note="with" value="${esc(e.with ?? "")}" maxlength="200" autocomplete="off" /></label>` +
        `<label>Route taken <input type="text" data-note="route" value="${esc(e.route ?? "")}" maxlength="200" autocomplete="off" /></label>` +
        `<label>Notes <textarea data-note="note" rows="3" maxlength="2000">${esc(e.note ?? "")}</textarea></label>` +
        `<p class="hint">Kept in this browser with your climbed list, and included when you export it.</p></details>`
      : "")
  );
}

document.getElementById("panel-body")!.addEventListener("click", (e) => {
  if (!currentPeak || (e.target as HTMLElement).id !== "climb-toggle") return;
  setClimbed(currentPeak, !isClimbed(currentPeak.id));
  announce(isClimbed(currentPeak.id) ? `${currentPeak.name} marked as climbed` : `${currentPeak.name} removed from your climbed list`);
  showPeak(currentPeak, { push: false, keepScroll: true });
  document.getElementById("climb-toggle")?.focus();
});
// A photo whose thumbnail fails falls back to the full file once, then is dropped.
document.getElementById("panel-body")!.addEventListener(
  "error",
  (e) => {
    const img = e.target as HTMLImageElement;
    if (!(img instanceof HTMLImageElement) || !img.closest(".peak-photo")) return;
    const full = img.dataset.full;
    if (full && img.src !== full) {
      img.removeAttribute("srcset");
      img.src = full;
    } else img.closest("figure")?.remove();
  },
  true,
);

// Ctrl+P / Cmd+P: start the printed route map's tiles (best effort; the Print button waits for them).
window.addEventListener("beforeprint", () => void fillRouteMap(document.getElementById("panel-body")!, 0));

const pageUrlOf = (m: Mountain) => shareUrlFor({ iso: m.id.split("-")[0], peakId: m.id, params: new URLSearchParams() });
document.getElementById("panel-body")!.addEventListener("click", (e) => {
  if (!currentPeak || !(e.target as HTMLElement).closest("button[data-gpx]")) return;
  const m = currentPeak;
  void import("./gpx").then(({ gpxFor, fileSafe }) => downloadFile(`${fileSafe(m.name)}.gpx`, "application/gpx+xml", gpxFor(m.name, [m], pageUrlOf)));
});

function tripControl(m: Mountain): string {
  const on = inTrip(m.id);
  return `<button type="button" id="trip-toggle" aria-pressed="${on}">${on ? "✓ In your trip" : "+ Add to trip"}</button>`;
}
document.getElementById("panel-body")!.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("#trip-toggle");
  if (!currentPeak || !b) return;
  toggleTrip(currentPeak);
  const on = inTrip(currentPeak.id);
  announce(on ? `${currentPeak.name} added to your trip: ${tripEntries().length} ${tripEntries().length === 1 ? "peak" : "peaks"}` : `${currentPeak.name} removed from your trip`);
});

// ---------- Trip ----------
// The card lists the trip's peaks in order; the map shows them numbered, joined by a dashed line.
const tripEl = document.getElementById("trip")!;
const tripBody = document.getElementById("trip-body")!;
const tripBtn = document.getElementById("trip-btn") as HTMLButtonElement;
const tripLayer = L.layerGroup();
/** A trip opened from someone's link, shown instead of the saved one until saved or closed. */
let sharedTrip: TripEntry[] | null = null;
let tripNote: string | undefined;
let tripPeaks: Mountain[] = [];

const tripOpen = () => !tripEl.hidden;
const shownTrip = (): readonly TripEntry[] => sharedTrip ?? tripEntries();

function updateTripButton() {
  const count = tripEntries().length;
  tripBtn.hidden = count === 0 && !tripOpen();
  document.getElementById("trip-count")!.textContent = count ? String(count) : "";
  tripBtn.setAttribute("aria-label", `Trip, ${count} ${count === 1 ? "peak" : "peaks"}`);
}

/** Full records for the trip's peaks, loading their countries (and route details) as needed. */
async function resolveTrip(list: readonly TripEntry[]): Promise<(Mountain | TripEntry)[]> {
  const isos = [...new Set(list.map((e) => e.iso))].filter(hasData);
  await Promise.all(isos.map((iso) => loadMountains(iso).catch(() => [])));
  const out = list.map((e) => mountainsByIso.get(e.iso)?.find((m) => m.id === e.id) ?? e);
  await Promise.all(out.map((p) => ("lat" in p ? ensureDetails(p).catch(() => undefined) : undefined)));
  if (currentIso) renderStatus();
  else setStatus("Click a highlighted country to explore its mountains.");
  return out;
}

let tripRender = 0;
async function drawTrip() {
  updateTripButton();
  if (!tripOpen()) return;
  const token = ++tripRender;
  const list = shownTrip();
  const quick = list.map((e) => mountainsByIso.get(e.iso)?.find((m) => m.id === e.id) ?? e);
  const view = {
    shared: !!sharedTrip,
    countryName: (iso: string) => configByIso.get(iso)?.name ?? iso,
    note: tripNote,
    day: (id: string) => list.find((e) => e.id === id)?.day,
    weather: weatherGood,
  };
  renderTrip(tripBody, { ...view, peaks: quick });
  const peaks = await resolveTrip(list);
  if (token !== tripRender) return;
  renderTrip(tripBody, { ...view, peaks });
  // The summit forecast for each planned day in the next week (Open-Meteo gives eight days).
  const soon = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  const dated = peaks.filter((p): p is Mountain => "lat" in p && !!view.day(p.id) && view.day(p.id)! >= today && view.day(p.id)! <= soon);
  if (dated.length && dated.some((m) => weatherGood(m, view.day(m.id)!) === undefined)) {
    void loadWeather(dated).then(
      () => {
        if (token === tripRender) renderTrip(tripBody, { ...view, peaks });
      },
      () => {},
    );
  }
  void fillQr(tripBody);
  tripPeaks = peaks.filter((p): p is Mountain => "lat" in p);
  tripLayer.clearLayers();
  if (tripPeaks.length > 1) L.polyline(tripPeaks.map((m) => [m.lat, m.lon] as L.LatLngTuple), { color: "#1d4ed8", weight: 3, dashArray: "6 8", opacity: 0.8, interactive: false }).addTo(tripLayer);
  // Each peak's estimated route, where the data has one.
  for (const m of tripPeaks) {
    const line = m.route?.line;
    if (!line || line.length < 2) continue;
    const pts = line.map(([lat, lon]) => [lat, lon] as L.LatLngTuple);
    L.polyline(pts, { color: "#fff", weight: 6, opacity: 0.9, interactive: false }).addTo(tripLayer);
    L.polyline(pts, { color: "#ea580c", weight: 3, opacity: 1, interactive: false, className: "trip-route" }).addTo(tripLayer);
  }
  tripPeaks.forEach((m, i) => {
    const mk = L.marker([m.lat, m.lon], {
      icon: L.divIcon({ className: "", html: `<div class="trip-marker">${i + 1}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }),
      title: `${i + 1}. ${m.name}`,
      zIndexOffset: 1000,
      keyboard: false,
    });
    mk.bindTooltip(`${i + 1}. ${m.name} · ${height(m.heightM, m.heightFt)}`, { direction: "top", offset: [0, -12] });
    mk.on("click", () => void openTripPeak(m.id));
    mk.addTo(tripLayer);
  });
}

function setTripOpen(open: boolean, opts: { focus?: boolean } = {}) {
  if (open && !climbsEl.hidden) setClimbsOpen(false);
  tripEl.hidden = !open;
  tripBtn.setAttribute("aria-expanded", String(open));
  document.body.classList.toggle("trip-open", open);
  if (open) {
    map.addLayer(tripLayer);
    void drawTrip();
    if (opts.focus) document.getElementById("trip-close")?.focus();
  } else {
    map.removeLayer(tripLayer);
    sharedTrip = null;
    tripNote = undefined;
    updateTripButton();
  }
}

async function openTripPeak(id: string) {
  const iso = id.split("-")[0];
  history.pushState(null, "", buildHash({ iso, peakId: id, params: new URLSearchParams() }));
  await applyRoute(parseHash());
}

function fitTrip() {
  if (!tripPeaks.length) return;
  const b = L.latLngBounds(tripPeaks.map((m) => [m.lat, m.lon] as L.LatLngTuple));
  for (const m of tripPeaks) for (const [lat, lon] of m.route?.line ?? []) b.extend([lat, lon]);
  map.fitBounds(b, { ...viewPadding(), maxZoom: 12 });
}

/** "#/trip?p=a,b": open those peaks as a trip. Saved as yours if you have none, else offered. */
async function openSharedTrip(ids: string[], days: string[] = []) {
  const known = ids.filter((id) => hasData(id.split("-")[0]));
  const peaks: TripEntry[] = [];
  for (const iso of new Set(known.map((id) => id.split("-")[0]))) await loadMountains(iso).catch(() => []);
  for (const id of known) {
    const m = mountainsByIso.get(id.split("-")[0])?.find((x) => x.id === id);
    if (m) {
      const [entry] = entriesFor([m]);
      const d = days[ids.indexOf(id)];
      peaks.push(d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? { ...entry, day: d } : entry);
    }
  }
  const missing = ids.length - peaks.length;
  const same = peaks.length === tripEntries().length && peaks.every((p, i) => tripEntries()[i]?.id === p.id && (tripEntries()[i]?.day ?? "") === (p.day ?? ""));
  if (!tripEntries().length || same) {
    if (!same) setTrip(peaks, "replace");
    sharedTrip = null;
    tripNote = same ? undefined : "Saved as your trip.";
  } else sharedTrip = peaks;
  if (missing) tripNote = `${tripNote ? tripNote + " " : ""}${missing} ${missing === 1 ? "peak" : "peaks"} in the link couldn't be found.`;
  setTripOpen(true);
  await drawTrip();
  fitTrip();
}

tripBtn.addEventListener("click", () => setTripOpen(!tripOpen(), { focus: true }));
document.getElementById("trip-close")!.addEventListener("click", () => {
  setTripOpen(false);
  tripBtn.focus();
});
window.addEventListener("tripchange", () => {
  void drawTrip();
  const b = document.getElementById("trip-toggle");
  if (b && currentPeak) {
    const on = inTrip(currentPeak.id);
    b.setAttribute("aria-pressed", String(on));
    b.textContent = on ? "✓ In your trip" : "+ Add to trip";
  }
});
tripBody.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.dataset.day && !sharedTrip) setTripDay(t.dataset.day, t.value);
});

// Drag a peak by its grip to a new place (the ↑ ↓ buttons do the same from the keyboard).
let dragId: string | null = null;
tripBody.addEventListener("pointerdown", (e) => {
  const grip = (e.target as HTMLElement).closest<HTMLElement>("[data-grip]");
  if (!grip || sharedTrip) return;
  e.preventDefault();
  dragId = grip.dataset.grip!;
  grip.setPointerCapture(e.pointerId);
  grip.closest("li")?.classList.add("dragging");
});
tripBody.addEventListener("pointermove", (e) => {
  if (!dragId) return;
  const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLLIElement>(".trip-list > li");
  for (const li of tripBody.querySelectorAll(".trip-list > li.drop-above, .trip-list > li.drop-below")) li.classList.remove("drop-above", "drop-below");
  if (over && over.dataset.id !== dragId) {
    const r = over.getBoundingClientRect();
    over.classList.add(e.clientY < r.top + r.height / 2 ? "drop-above" : "drop-below");
  }
});
const endDrag = (e: PointerEvent) => {
  if (!dragId) return;
  const id = dragId;
  dragId = null;
  const items = [...tripBody.querySelectorAll<HTMLLIElement>(".trip-list > li")];
  const target = items.find((li) => li.classList.contains("drop-above") || li.classList.contains("drop-below"));
  for (const li of items) li.classList.remove("dragging", "drop-above", "drop-below");
  if (!target || e.type === "pointercancel") return;
  const order = items.map((li) => li.dataset.id).filter((x) => x !== id);
  let to = order.indexOf(target.dataset.id!);
  if (target.classList.contains("drop-below") || e.clientY >= target.getBoundingClientRect().top + target.offsetHeight / 2) to += 1;
  moveTripTo(id, to);
  const name = tripEntries().find((x) => x.id === id)?.name;
  announce(`${name ?? "Peak"} moved to number ${tripEntries().findIndex((x) => x.id === id) + 1}`);
};
tripBody.addEventListener("pointerup", endDrag);
tripBody.addEventListener("pointercancel", endDrag);

tripBody.addEventListener("click", async (e) => {
  const t = e.target as HTMLElement;
  const open = t.closest<HTMLButtonElement>("button.trip-open");
  if (open) return void openTripPeak(open.dataset.id!);
  const move = t.closest<HTMLButtonElement>("button[data-move]");
  if (move) {
    moveInTrip(move.dataset.id!, Number(move.dataset.move));
    // Keep focus on the same control of the moved peak once the card redraws.
    requestAnimationFrame(() => tripBody.querySelector<HTMLButtonElement>(`button[data-move="${move.dataset.move}"][data-id="${CSS.escape(move.dataset.id!)}"]:not([disabled])`)?.focus());
    return;
  }
  const remove = t.closest<HTMLButtonElement>("button[data-remove]");
  if (remove) {
    const name = tripEntries().find((x) => x.id === remove.dataset.remove)?.name;
    removeFromTrip(remove.dataset.remove!);
    announce(`${name} removed from your trip`);
    requestAnimationFrame(() => (tripBody.querySelector<HTMLElement>("button.trip-open, button") ?? document.getElementById("trip-close"))?.focus());
    return;
  }
  const act = t.closest<HTMLButtonElement>("button[data-trip]")?.dataset.trip;
  if (act === "show") fitTrip();
  else if (act === "offline") {
    const note = document.getElementById("trip-offline");
    const say = (t: string) => note && (note.textContent = t);
    const peaks = tripPeaks;
    const offBtn = t.closest<HTMLButtonElement>("button[data-trip]")!;
    if (!peaks.length) return;
    const dataUrls = [...new Set(peaks.flatMap((m) => {
      const iso = m.id.split("-")[0];
      const split = configByIso.get(iso)?.split === true;
      const base = `${import.meta.env.BASE_URL}data/${iso}`;
      return split ? [`${base}.lite.json`, `${base}.details-${m.detail}.json`] : [`${base}.json`];
    }))];
    offBtn.disabled = true;
    say("Saving for offline…");
    import("./offline")
      .then(({ saveForOffline }) => saveForOffline(peaks, dataUrls, (done, total) => say(`Saving map for offline… ${done} of ${total}`)))
      .then((r) =>
        say(
          `Saved for offline on this device: ${peaks.length} ${peaks.length === 1 ? "peak" : "peaks"} and ${r.tiles} map tiles around ${peaks.length === 1 ? "its route" : "their routes"}` +
            (r.failed ? ` (${r.failed} tiles couldn't be fetched; try again later)` : "") +
            ". Open the trip with no signal and they'll still be there.",
        ),
      )
      .catch((e) =>
        say(
          String(e?.message) === "no-sw"
            ? "This browser isn't keeping an offline copy yet. Reload the page once, then try again."
            : "Couldn't save for offline. Check your connection and try again.",
        ),
      )
      .finally(() => (offBtn.disabled = false));
  } else if (act === "gpx") {
    const peaks = tripPeaks;
    if (peaks.length)
      void import("./gpx").then(({ gpxFor }) =>
        downloadFile(`mountain-map-trip-${new Date().toISOString().slice(0, 10)}.gpx`, "application/gpx+xml", gpxFor("Mountain Map trip", peaks, pageUrlOf)),
      );
  } else if (act === "print") {
    document.body.classList.add("printing-trip");
    window.addEventListener("afterprint", () => document.body.classList.remove("printing-trip"), { once: true });
    window.print();
  } else if (act === "copy") {
    const b = t.closest<HTMLButtonElement>("button")!;
    const url = `${location.origin}${import.meta.env.BASE_URL}${tripHash(shownTrip().map((x) => x.id), shownTrip().map((x) => x.day))}`;
    try {
      if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "Mountain Map trip", url });
      else {
        await navigator.clipboard.writeText(url);
        b.textContent = "Copied";
      }
    } catch {
      b.textContent = "Couldn't copy";
    }
    setTimeout(() => (b.textContent = "Copy trip link"), 1500);
  } else if (act === "clear") {
    if (confirm("Remove all peaks from your trip?")) clearTrip();
  } else if (act === "replace" || act === "add") {
    setTrip([...(sharedTrip ?? [])], act);
    sharedTrip = null;
    tripNote = act === "replace" ? "Saved as your trip." : "Added to your trip.";
    void drawTrip();
  }
});
updateTripButton();

// ---------- Your climbs ----------
const climbsEl = document.getElementById("climbs")!;
const climbsBody = document.getElementById("climbs-body")!;
const climbsLayer = L.layerGroup();
let climbsPeaks: Mountain[] = [];
const climbsOpen = () => !climbsEl.hidden;

function climbsView(): ClimbsView {
  const entries = climbedEntries();
  const byIso = new Map<string, number>();
  for (const e of entries) byIso.set(e.iso, (byIso.get(e.iso) ?? 0) + 1);
  const countries = [...byIso]
    .map(([iso, done]) => {
      const cfg = configByIso.get(iso);
      return { iso, name: cfg?.name ?? iso, group: cfg?.groupName ?? "peaks", done, total: mountainsByIso.get(iso)?.length ?? cfg?.peakCount ?? null };
    })
    .sort((a, b) => b.done - a.done || a.name.localeCompare(b.name));
  return { entries, countries };
}

let climbsRender = 0;
async function drawClimbs() {
  document.getElementById("climbs-link")!.hidden = totalClimbed() === 0;
  if (!climbsOpen()) return;
  const token = ++climbsRender;
  renderClimbs(climbsBody, climbsView());
  // The map shows every climbed peak, loading the countries they're in.
  const isos = [...new Set(climbedEntries().map((e) => e.iso))].filter(hasData);
  await Promise.all(isos.map((iso) => loadMountains(iso).catch(() => [])));
  if (token !== climbsRender) return;
  if (!currentIso) setStatus("Click a highlighted country to explore its mountains.");
  else renderStatus();
  renderClimbs(climbsBody, climbsView()); // totals now from the loaded data
  climbsPeaks = climbedEntries()
    .map((e) => mountainsByIso.get(e.iso)?.find((m) => m.id === e.id))
    .filter((m): m is Mountain => !!m);
  climbsLayer.clearLayers();
  for (const m of climbsPeaks) {
    const mk = L.marker([m.lat, m.lon], { icon: L.divIcon({ className: "", html: `<div class="climbed-marker"></div>`, iconSize: [14, 14], iconAnchor: [7, 7] }), title: m.name, keyboard: false, zIndexOffset: 900 });
    mk.bindTooltip(`✓ ${m.name} · ${height(m.heightM, m.heightFt)}`, { direction: "top", offset: [0, -8] });
    mk.on("click", () => void openTripPeak(m.id));
    mk.addTo(climbsLayer);
  }
}

function setClimbsOpen(open: boolean, opts: { focus?: boolean } = {}) {
  if (open && tripOpen()) setTripOpen(false);
  climbsEl.hidden = !open;
  document.body.classList.toggle("climbs-open", open);
  if (open) {
    closeFilters();
    map.addLayer(climbsLayer);
    void drawClimbs();
    if (opts.focus) document.getElementById("climbs-close")?.focus();
  } else map.removeLayer(climbsLayer);
}

let climbsOpener: HTMLElement | null = null;
document.addEventListener("click", (e) => {
  const opener = (e.target as HTMLElement).closest<HTMLElement>("[data-open-climbs]");
  if (!opener) return;
  climbsOpener = opener;
  setClimbsOpen(true, { focus: true });
});
/** Close Your climbs and put focus back where it was opened from (or the search box). */
function closeClimbs() {
  setClimbsOpen(false);
  const back = climbsOpener && climbsOpener.offsetParent !== null ? climbsOpener : searchInput;
  back.focus();
}
document.getElementById("climbs-close")!.addEventListener("click", closeClimbs);
window.addEventListener("climbedchange", () => void drawClimbs());
climbsBody.addEventListener("click", async (e) => {
  const t = e.target as HTMLElement;
  const open = t.closest<HTMLButtonElement>("button.trip-open");
  if (open) return void openTripPeak(open.dataset.id!);
  const act = t.closest<HTMLButtonElement>("button[data-climbs]");
  if (act?.dataset.climbs === "show" && climbsPeaks.length) {
    map.fitBounds(L.latLngBounds(climbsPeaks.map((m) => [m.lat, m.lon] as L.LatLngTuple)), { ...viewPadding(), maxZoom: 11 });
  } else if (act?.dataset.climbs === "picture") {
    const blob = await climbsPicture(climbsView(), `${location.origin}${import.meta.env.BASE_URL}`);
    const file = new File([blob], "my-climbs.png", { type: "image/png" });
    try {
      if (navigator.canShare?.({ files: [file] }) && window.matchMedia("(pointer: coarse)").matches) await navigator.share({ files: [file], title: "My climbs" });
      else downloadFile("my-climbs.png", "image/png", blob);
    } catch {
      /* share sheet closed */
    }
  }
});
void drawClimbs();

document.getElementById("panel-body")!.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (currentPeak && t.id === "climb-date") setClimbedDate(currentPeak.id, t.value);
  const field = (t as HTMLElement).dataset.note as NoteField | undefined;
  if (currentPeak && field) setClimbedNote(currentPeak.id, field, t.value);
});

// A tick changes that peak's icon, its list row and the progress count.
window.addEventListener("climbedchange", () => {
  if (!currentIso) return;
  for (const m of mountainsByIso.get(currentIso) ?? []) {
    const marker = markerPool.get(m.id);
    const climbed = isClimbed(m.id);
    if (!marker || drawnClimbed.get(marker) === climbed) continue;
    drawnClimbed.set(marker, climbed);
    marker.setIcon(peakIcon(m.difficulty, isEstimated(m), climbed));
    marker.setTooltipContent(tooltipText(m));
    marker.getElement()?.setAttribute("aria-label", markerLabel(m));
  }
  // The climbed filter may change which peaks pass; only the difference is redrawn.
  renderMarkers(mountainsByIso.get(currentIso) ?? []);
  refreshList();
  renderStatus();
});

/** Previous/next peak in the list's order (filters and sort). */
function stepPeak(delta: number) {
  if (!currentPeak) return;
  const order = orderedPeaks();
  const next = order[order.findIndex((x) => x.id === currentPeak!.id) + delta];
  if (!next) return;
  focusPeak(next);
  syncUrl("push");
  // Keep keyboard focus on the button that was used (the nav is re-rendered).
  if (document.activeElement === document.body || !document.activeElement?.isConnected)
    (
      document.querySelector<HTMLElement>(`#panel-nav button[data-step="${delta}"]:not([disabled])`) ??
      document.querySelector<HTMLElement>("#panel-title")
    )?.focus();
}

// The open peak's estimated route (Mountain.route.line), when the data has one.
const routeLayer = L.layerGroup().addTo(map);
routeLayer.on("layeradd", (e) => (e.layer as L.Path).bringToFront?.());
let routeLine: L.Polyline | null = null;
function drawRoute(m: Mountain | null) {
  routeLayer.clearLayers();
  routeLine = null;
  const line = m?.route?.line;
  if (!line || line.length < 2) return;
  const pts = line.map(([lat, lon]) => [lat, lon] as L.LatLngTuple);
  L.polyline(pts, { color: "#fff", weight: 7, opacity: 0.9, interactive: false }).addTo(routeLayer); // casing, to stand out on any map colour
  routeLine = L.polyline(pts, { color: "#ea580c", weight: 4, opacity: 1, interactive: false });
  routeLine.addTo(routeLayer);
  L.circleMarker(pts[0], { radius: 6, color: "#fff", weight: 2, fillColor: "#ea580c", fillOpacity: 1, interactive: false }).addTo(routeLayer);
}
// Zoomed right in, the routes of every peak in view show as fainter lines (the open peak's stays on
// top). Split country data keeps lines in detail files: at most two missing files are fetched per move.
const ROUTES_ZOOM = 13;
const viewRoutes = L.layerGroup().addTo(map);
let viewRoutesTimer = 0;
function drawViewRoutes() {
  viewRoutes.clearLayers();
  if (!currentIso || map.getZoom() < ROUTES_ZOOM) return;
  const bounds = map.getBounds().pad(0.1);
  const inView = (mountainsByIso.get(currentIso) ?? []).filter((m) => passes(m) && bounds.contains([m.lat, m.lon])).slice(0, 60);
  const missing = new Set<string>();
  for (const m of inView) {
    if (m === currentPeak) continue;
    if (!hasDetails(m)) {
      if (missing.size < 2 && !missing.has(String(m.detail))) {
        missing.add(String(m.detail));
        void ensureDetails(m).then(() => {
          clearTimeout(viewRoutesTimer);
          viewRoutesTimer = window.setTimeout(drawViewRoutes, 50);
        }, () => {});
      }
      continue;
    }
    const line = m.route?.line;
    if (!line || line.length < 2) continue;
    const pts = line.map(([lat, lon]) => [lat, lon] as L.LatLngTuple);
    L.polyline(pts, { color: "#fff", weight: 5, opacity: 0.7, interactive: false }).addTo(viewRoutes);
    L.polyline(pts, { color: "#ea580c", weight: 2.5, opacity: 0.75, dashArray: "5 5", interactive: false, className: "view-route" }).addTo(viewRoutes);
  }
  routeLayer.eachLayer((l) => (l as L.Path).bringToFront?.());
}
map.on("moveend zoomend", () => {
  clearTimeout(viewRoutesTimer);
  viewRoutesTimer = window.setTimeout(drawViewRoutes, 150);
});
document.addEventListener("mm:change", () => {
  clearTimeout(viewRoutesTimer);
  viewRoutesTimer = window.setTimeout(drawViewRoutes, 150);
});

document.getElementById("panel-body")!.addEventListener("click", (e) => {
  if (routeLine && (e.target as HTMLElement).closest("button[data-route-fit]")) map.fitBounds(routeLine.getBounds(), { ...viewPadding(), maxZoom: 15 });
});

// Right-click (or long-press on a phone) anywhere on the map: the height there, from Open-Meteo's
// free elevation service (Copernicus 90 m data), and how far it is from the open peak.
const heightPopup = L.popup({ className: "height-pop", autoPan: false, closeButton: true });
let heightAsk = 0;
map.on("contextmenu", (e: L.LeafletMouseEvent) => {
  const { lat, lng } = e.latlng;
  const ask = ++heightAsk;
  const from = currentPeak ? ` · ${distance(distanceKm({ lat, lon: lng }, currentPeak))} from ${esc(currentPeak.name)}` : "";
  heightPopup.setLatLng(e.latlng).setContent(`<span role="status">Finding the height here…</span>`).openOn(map);
  void fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(5)}&longitude=${lng.toFixed(5)}`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((j: { elevation?: number[] }) => {
      if (ask !== heightAsk) return;
      const m = j.elevation?.[0];
      heightPopup.setContent(
        typeof m === "number" && Number.isFinite(m)
          ? `<span role="status"><strong>${height(Math.round(m))}</strong> here${from}</span>`
          : `<span role="status">No height known here.</span>`,
      );
    })
    .catch(() => ask === heightAsk && heightPopup.setContent(`<span role="status">Couldn't get the height here. Check your connection.</span>`));
});

function hidePeak(opts: { sync?: boolean } = {}) {
  drawRoute(null);
  if (!currentPeak) return closePanel();
  currentPeak = null;
  setActive(null);
  closePanel();
  updateTitle();
  if (opts.sync !== false) syncUrl("push");
  changed();
}
setPanelHandlers({ onClose: () => hidePeak(), onStep: stepPeak });

window.addEventListener("unitschange", () => {
  if (currentPeak) showPeak(currentPeak, { push: false, keepScroll: true });
  refreshList();
});

// Enter on the focused map: into the list at the peak nearest the centre, or to the country finder.
document.getElementById("map")!.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.target !== e.currentTarget) return;
  e.preventDefault();
  if (currentIso) {
    const c = map.getCenter();
    if (!focusNearest({ lat: c.lat, lon: c.lng })) flashStatus("No peaks in the list. Loosen the filters to see more.");
  } else {
    if (document.getElementById("countries")!.classList.contains("collapsed")) document.getElementById("countries-toggle")!.click();
    (document.getElementById("countries-q") as HTMLInputElement).focus();
  }
});

// ← / → step through peaks while the panel is open (not while typing, or while the map has focus for panning).
document.addEventListener("keydown", (e) => {
  if (!currentPeak || (e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.altKey || e.ctrlKey || e.metaKey) return;
  const t = e.target as HTMLElement;
  if (t instanceof Element && t.closest("input, select, textarea, #map, #list-items")) return;
  e.preventDefault();
  stepPeak(e.key === "ArrowLeft" ? -1 : 1);
});

function updateTitle() {
  const country = currentIso ? configByIso.get(currentIso)?.name : null;
  document.title = [currentPeak?.name, country, "Mountain Map"].filter(Boolean).join(" – ");
  document.getElementById("map")!.setAttribute(
    "aria-label",
    country
      ? `Map of ${country}'s peaks. Arrow keys pan, plus and minus zoom. Press Enter to go to the peak nearest the centre in the list.`
      : "World map. Arrow keys pan, plus and minus zoom. Press Enter to go to the list of countries with mountain data.",
  );
}

function markerLabel(m: Mountain) {
  const d = m.difficulty ? DIFFICULTY_NAME[m.difficulty].toLowerCase() : "not rated";
  const est = m.contentSource === "generated" || m.contentSource === "none";
  return `${m.name}, ${height(m.heightM, m.heightFt)}, ${d}${est ? " (estimated)" : ""}${isClimbed(m.id) ? ", climbed" : ""}`;
}

function currentRoute(): Route {
  return { iso: currentIso, peakId: currentPeak?.id ?? null, params: currentIso ? toParams() : new URLSearchParams() };
}

let applyingRoute = false;
function syncUrl(mode: "push" | "replace") {
  if (applyingRoute) return;
  const hash = buildHash(currentRoute());
  if (hash === location.hash || (!hash && !location.hash)) return;
  const url = hash || location.pathname + location.search;
  if (mode === "push") history.pushState(null, "", url);
  else history.replaceState(null, "", url);
}

/** Show whatever the URL describes (first load, Back/Forward, or an edited hash). */
async function applyRoute(r: Route) {
  if (r.iso === "CLIMBS") {
    history.replaceState(null, "", location.pathname + location.search);
    setClimbsOpen(true);
    return;
  }
  if (r.iso === "TRIP") {
    const ids = (r.params.get("p") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    const days = (r.params.get("d") ?? "").split(",").map((x) => x.trim());
    history.replaceState(null, "", location.pathname + location.search);
    await openSharedTrip(ids, days);
    return;
  }
  applyingRoute = true;
  try {
    if (!r.iso || !hasData(r.iso)) {
      if (currentIso) backToWorld();
      else hidePeak();
      return;
    }
    const m = r.peakId ? (await loadMountains(r.iso)).find((x) => x.id === r.peakId) : null;
    if (currentIso !== r.iso) await enterCountry(r.iso, null, { fit: !m });
    fromParams(r.params);
    if (m) {
      if (currentPeak?.id !== m.id) focusPeak(m);
    } else hidePeak();
  } catch (err) {
    console.error(err);
  } finally {
    applyingRoute = false;
    updateTitle();
    // Tidy the URL (e.g. unknown peak id, filters that were snapped to a valid band).
    syncUrl("replace");
  }
}
window.addEventListener("popstate", () => void applyRoute(parseHash()));

searchInput.addEventListener("focus", () => {
  updateResults(); // recent peaks straight away
  void ensureSearchIndex().then(updateResults);
});
searchInput.addEventListener("input", updateResults);
searchInput.addEventListener("blur", () => setTimeout(() => showResults(false), 100));
searchInput.addEventListener("keydown", (e) => {
  const items = [...results.querySelectorAll<HTMLLIElement>("li[role=option]")];
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (!items.length) return;
    activeIndex = (activeIndex + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items.forEach((li, i) => {
      li.classList.toggle("active", i === activeIndex);
      li.setAttribute("aria-selected", String(i === activeIndex));
    });
    searchInput.setAttribute("aria-activedescendant", items[activeIndex].id);
    items[activeIndex].scrollIntoView({ block: "nearest" });
  } else if (e.key === "Enter") {
    const target = items[activeIndex >= 0 ? activeIndex : 0];
    target?.dispatchEvent(new MouseEvent("mousedown"));
  } else if (e.key === "Escape") {
    showResults(false);
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || document.activeElement === searchInput) return;
  // Escape closes the panel that has focus: the trip or Your climbs, else the peak.
  const inside = document.activeElement?.closest("#trip, #climbs");
  if (inside?.id === "trip") {
    setTripOpen(false);
    tripBtn.focus();
  } else if (inside?.id === "climbs") closeClimbs();
  else hidePeak();
});

// The list sits under the toolbar, whose height changes as it wraps.
const toolbar = document.getElementById("toolbar")!;
new ResizeObserver(() => document.documentElement.style.setProperty("--toolbar-h", `${toolbar.offsetHeight}px`)).observe(toolbar);

// ---------- Legend + status ----------
const statusEl = document.getElementById("status")!;
function setStatus(text: string) {
  statusEl.textContent = text;
}

let flash: { text: string; until: number } | null = null;
/** Screen-reader announcement, spoken once things settle (the visual status line is not a live region). */
let announceTimer = 0;
function announce(text: string) {
  clearTimeout(announceTimer);
  announceTimer = window.setTimeout(() => {
    const el = document.getElementById("announcer")!;
    el.textContent = "";
    requestAnimationFrame(() => (el.textContent = text));
  }, 700);
}

function flashStatus(text: string) {
  announce(text);
  flash = { text, until: Date.now() + 6000 };
  renderStatus();
  setTimeout(renderStatus, 6100);
}

const n = (x: number) => x.toLocaleString("en-GB");

/** "3,000 ft+" or "2,000 m+, 100 m prominence". */

// ---------- World view: countries with data ----------
// Grouped by continent (or a config's `area`), with a filter box; the card can be hidden, remembered.
const countriesNav = document.getElementById("countries")!;
const countriesList = document.getElementById("countries-list")!;
const countriesQ = document.getElementById("countries-q") as HTMLInputElement;
const countriesToggle = document.getElementById("countries-toggle") as HTMLButtonElement;
const COUNTRIES_KEY = "mountain-map-countries-hidden-v1";

function renderCountries() {
  document.getElementById("countries-n")!.textContent = `(${configs.length})`;
  const q = normalise(countriesQ.value);
  const groups = new Map<string, CountryConfig[]>();
  for (const c of configs) {
    if (q && !normalise(c.name).includes(q)) continue;
    const a = areaOf(c.iso, c.area);
    groups.set(a, [...(groups.get(a) ?? []), c]);
  }
  const order = [...groups.keys()].sort((a, b) => {
    const ia = AREA_ORDER.indexOf(a), ib = AREA_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });
  if (!order.length) {
    countriesList.innerHTML = `<p class="empty">No country with data matches “${esc(countriesQ.value)}”.</p>`;
    return;
  }
  countriesList.innerHTML = order
    .map((area, gi) => {
      const items = groups.get(area)!.sort((a, b) => a.name.localeCompare(b.name));
      return (
        `<h3 id="area-${gi}">${esc(area)} <span>${items.length}<span class="sr-only"> ${items.length === 1 ? "country" : "countries"}</span></span></h3><ul aria-labelledby="area-${gi}">` +
        items
          .map((c) => {
            const count = mountainsByIso.get(c.iso)?.length ?? c.peakCount;
            const done = climbedInCountry(c.iso);
            const bits = [count != null ? `${n(count)} ${c.groupName ?? "peaks"}` : "", ruleText(c)].filter(Boolean).join(", ");
            return (
              `<li><button type="button" data-iso="${esc(c.iso)}"${offline && !savedIsos.has(c.iso) ? ' class="unsaved"' : ""}>` +
              `<span class="cn">${esc(c.name)}</span><span class="sr-only">, </span>` +
              (offline && savedIsos.has(c.iso) ? `<span class="saved-tag">Saved</span><span class="sr-only">, </span>` : "") +
              (offline && !savedIsos.has(c.iso) ? `<span class="sr-only">not saved for offline, </span>` : "") +
              `<span class="cr">${esc(bits)}</span>` +
              (done ? `<span class="sr-only">, </span><span class="cd"><span aria-hidden="true">✓ </span>${n(done)} climbed</span>` : "") +
              `</button></li>`
            );
          })
          .join("") +
        `</ul>`
      );
    })
    .join("");
}

function setCountriesHidden(hidden: boolean, remember = true) {
  countriesNav.classList.toggle("collapsed", hidden);
  countriesToggle.setAttribute("aria-expanded", String(!hidden));
  countriesToggle.textContent = hidden ? "Show" : "Hide";
  if (remember) {
    try {
      localStorage.setItem(COUNTRIES_KEY, hidden ? "1" : "0");
    } catch {
      /* ignore */
    }
  }
}
countriesToggle.addEventListener("click", () => setCountriesHidden(!countriesNav.classList.contains("collapsed")));
{
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(COUNTRIES_KEY);
  } catch {
    /* ignore */
  }
  // Phones start with the card hidden so the map shows; after that, your choice is remembered.
  setCountriesHidden(saved === null ? isPhone() : saved === "1", false);
}
countriesQ.addEventListener("input", renderCountries);
countriesQ.addEventListener("keydown", (e) => {
  if (e.key === "Enter") countriesList.querySelector<HTMLButtonElement>("button[data-iso]")?.click();
});
countriesList.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-iso]");
  if (b) void enterCountry(b.dataset.iso!).then(() => syncUrl("push"));
});
window.addEventListener("climbedchange", renderCountries);
renderCountries();

/** In a country: the rule, how many peaks pass the filters, a count per difficulty and "Zoom to these". */
function renderStatus() {
  if (!currentIso) return;
  const cfg = configByIso.get(currentIso)!;
  const all = mountainsByIso.get(currentIso) ?? [];
  const shown = all.filter(passes);
  const rule = ruleText(cfg);
  const counts = DIFF_KEYS.map((d) => [d, shown.filter((m) => (m.difficulty ?? "none") === d).length] as const).filter(([, c]) => c);
  const note = flash && flash.until > Date.now() ? `<span class="note">${esc(flash.text)}</span> ` : "";
  statusEl.innerHTML =
    note +
    `<span class="where" title="${esc(rule)}"><strong>${esc(cfg.name)}</strong>: ` +
    (shown.length === all.length ? `${n(all.length)} peaks` : `${n(shown.length)} of ${n(all.length)} peaks`) +
    `${rule ? ` <span class="rule">(${esc(rule)})</span>` : ""}</span>` +
    `<span class="mix">${counts
      .map(([d, c]) => {
        const name = d === "none" ? "not rated" : DIFFICULTY_NAME[d].toLowerCase();
        return `<span title="${n(c)} ${name}"><span class="swatch ${d}" aria-hidden="true"></span>${n(c)}<span class="mix-name"> ${name}</span><span class="sr-only">,</span></span>`;
      })
      .join("")}</span>` +
    progressHtml(cfg, all) +
    (shown.length ? `<button type="button" id="zoom-results">Zoom to these</button>` : "");
}
/** Your progress through this country's list ("12 of 282 Munros and Furths"), with a way to see what's left. */
function progressHtml(cfg: CountryConfig, all: Mountain[]): string {
  const done = climbedCount(all);
  if (!done) return "";
  const group = cfg.groupName ?? "peaks";
  const left = all.length - done;
  const todo = getClimbedFilter() === "todo";
  return (
    `<span class="progress"><span>✓ ${n(done)} of ${n(all.length)} ${esc(group)} climbed</span>` +
    `<progress max="${all.length}" value="${done}" aria-label="${esc(`${n(done)} of ${n(all.length)} ${group} climbed`)}"></progress>` +
    (left ? `<button type="button" id="show-left">${todo ? "Show all" : `Show the ${n(left)} left`}</button>` : `<span class="all-done">All done!</span>`) +
    `</span>`
  );
}
statusEl.addEventListener("click", (e) => {
  const id = (e.target as HTMLElement).id;
  if (id === "zoom-results") zoomToResults();
  if (id === "show-left") {
    const todo = getClimbedFilter() === "todo";
    document.querySelector<HTMLInputElement>(`#filters input[name="climbed"][value="${todo ? "all" : "todo"}"]`)?.click();
    renderStatus();
    document.getElementById("show-left")?.focus();
  }
});

document.getElementById("legend")!.innerHTML =
  DIFFICULTIES.map(
    (d) =>
      `<span class="item" title="${DIFFICULTY_LABEL[d]} (${DIFFICULTY_DOTS[d]} dot${DIFFICULTY_DOTS[d] > 1 ? "s" : ""} on the map)">${peakSvg(d, false, false, 20, 18)}${DIFFICULTY_NAME[d]}</span>`,
  ).join("") +
  `<span class="item est-item" title="Pale, dashed peaks have no written route: difficulty and route are estimated from map data">${peakSvg(null, true, false, 20, 18)}Estimated</span>`;


// Expose a tiny hook for automated checks.
// "Peaks near me": find you, open your country (or the nearest with data) and list its peaks by distance.
let hereMarker: L.CircleMarker | null = null;
document.getElementById("near-me")!.addEventListener("click", () => {
  if (!("geolocation" in navigator)) return flashStatus("This browser can't share your location.");
  setStatus("Finding your location…");
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const here = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      const features = (countriesLayer?.toGeoJSON() as GeoJSON.FeatureCollection | undefined)?.features ?? [];
      const pick = countryFor(here, features, hasData);
      if (!pick) return flashStatus("Couldn't work out which country you're in.");
      await enterCountry(pick.iso, null, { fit: false });
      syncUrl("push");
      hereMarker?.remove();
      hereMarker = L.circleMarker([here.lat, here.lon], { radius: 8, color: "#fff", weight: 3, fillColor: "#2563eb", fillOpacity: 1, interactive: false })
        .bindTooltip("You are here", { permanent: false })
        .addTo(map);
      const nearest = [...orderedPeaks()].sort((a, b) => distanceKm(here, a) - distanceKm(here, b)).slice(0, 8);
      const b = L.latLngBounds([[here.lat, here.lon], ...nearest.map((m) => [m.lat, m.lon] as L.LatLngTuple)]);
      map.fitBounds(b, { ...viewPadding(), maxZoom: 11 });
      showNearest(here);
      const name = configByIso.get(pick.iso)?.name ?? pick.iso;
      flashStatus(pick.inside ? `Peaks in ${name}, nearest first.` : `No mountain data where you are yet. The nearest country with data is ${name}; its peaks are listed nearest first.`);
    },
    (err) =>
      flashStatus(
        err.code === err.PERMISSION_DENIED ? "Location not allowed. Allow location for this site to find peaks near you." : "Couldn't find your location. Try again outdoors or with Wi-Fi on.",
      ),
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 },
  );
});

// Review mode for checking the content: loaded only when the address has ?review.
if (new URLSearchParams(location.search).has("review"))
  void import("./review").then(({ initReview }) =>
    initReview({
      iso: () => currentIso,
      peak: () => currentPeak,
      peaks: () => (currentIso ? mountainsByIso.get(currentIso) ?? [] : []),
      open: (m) => {
        focusPeak(m);
        syncUrl("push");
      },
    }),
  );

(window as unknown as { mountainMap: unknown }).mountainMap = { map, enterCountry, backToWorld, markerById, configByIso };

fillHome(configs.filter((c) => hasData(c.iso)));
adoptPathRoute(); // opened from a peak or country page (/p/<id>/, /c/<ISO>/)
updateTitle();
void loadCountries().then(() => {
  const first = parseHash();
  const homeIso = getHome();
  if (!location.hash && homeIso && configByIso.has(homeIso) && hasData(homeIso)) {
    void enterCountry(homeIso).then(() => syncUrl("replace"));
    return;
  }
  if (!first.iso || first.iso === "TRIP" || first.iso === "CLIMBS") worldView(false);
  if (location.hash) void applyRoute(first);
});

// ---------- Offline ----------
// The service worker keeps the page, the countries you've opened and the map tiles you've looked at.
// Only in the built site: in development it would serve stale code.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`));
}
// While offline: a note in the top bar, and countries not saved on this device greyed out (on the
// world map and in the list) so it's clear which will open.
async function findSaved() {
  savedIsos = new Set(mountainsByIso.keys());
  try {
    for (const name of await caches.keys()) {
      if (!name.startsWith("data-")) continue;
      for (const req of await (await caches.open(name)).keys()) {
        const m = req.url.match(/\/data\/([A-Z]{2})\.(?:lite\.)?json/);
        if (m) savedIsos.add(m[1]);
      }
    }
  } catch {
    /* no cache storage here */
  }
}
const offlineNote = document.createElement("p");
offlineNote.id = "offline-note";
offlineNote.className = "offline-note";
offlineNote.hidden = true;
offlineNote.innerHTML = `<span aria-hidden="true">●</span> Offline: showing what's saved on this device`;
document.querySelector(".side-top")?.after(offlineNote);
async function setOffline(on: boolean) {
  offline = on;
  if (on) await findSaved();
  offlineNote.hidden = !on;
  document.body.classList.toggle("offline", on);
  renderCountries();
  countriesLayer?.setStyle(baseStyle);
}
window.addEventListener("offline", () => void setOffline(true));
window.addEventListener("online", () => void setOffline(false));
if (offline) void setOffline(true);

const connectionNote = (text: string) => (currentIso ? flashStatus(text) : (setStatus(text), announce(text)));
window.addEventListener("offline", () =>
  connectionNote("You're offline. Countries you've opened before, and map areas you've looked at, still work."),
);
window.addEventListener("online", () => connectionNote("Back online."));
