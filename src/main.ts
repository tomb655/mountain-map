import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MarkerClusterGroup } from "leaflet.markercluster";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import "./style.css";
import countryConfigs from "../data/countries.json";
import { DIFFICULTIES, type CountryConfig, type Mountain } from "./types";
import { peakIcon, DIFFICULTY_LABEL, DIFFICULTY_NAME, DIFFICULTY_COLOUR } from "./icons";
import { initFilters, passes, setCountry, resetFilters, closeFilters, toParams, fromParams } from "./filters";
import { openPanel, closePanel, setPanelHandlers } from "./panel";
import { parseHash, buildHash, urlFor, type Route } from "./router";
import { initList, setListData, refreshList, setActive, orderedPeaks } from "./list";
import { esc, normalise } from "./util";
import { height } from "./units";
import { isClimbed, climbedEntry, setClimbed, setClimbedDate, climbedCount, climbedInCountry } from "./climbed";

const configs = countryConfigs as CountryConfig[];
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

L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
  subdomains: "abc",
  maxZoom: 17,
  noWrap: true,
  attribution:
    'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, ' +
    '<a href="http://viewfinderpanoramas.org">SRTM</a> | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> ' +
    '(<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>) | Borders: <a href="https://www.naturalearthdata.com">Natural Earth</a> | ' +
    'UK and Irish hills: <a href="https://www.hills-database.co.uk">DoBIH</a> (CC BY 4.0) | ' +
    'Alpine prominence: <a href="https://registry.opendata.aws/copernicus-dem/">Copernicus DEM</a> (&copy; DLR, Airbus; EU/ESA) | ' +
    'Route grades: <a href="https://www.camptocamp.org">Camptocamp</a> (CC BY-SA)',
}).addTo(map);

// ---------- State ----------
let currentIso: string | null = null;
let currentPeak: Mountain | null = null;
const mountainsByIso = new Map<string, Mountain[]>();
const markerById = new Map<string, L.Marker>();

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

const cluster = new MarkerClusterGroup({
  showCoverageOnHover: false,
  maxClusterRadius: 40,
  disableClusteringAtZoom: 12,
  spiderfyOnMaxZoom: true,
  chunkedLoading: true,
  iconCreateFunction: clusterIcon as never,
});
// The plugin ships its own Leaflet typings, which don't line up with @types/leaflet; at runtime it is a normal layer.
const clusterLayer = cluster as unknown as L.Layer;

// ---------- Countries layer ----------
const hasData = (iso: string) => configByIso.has(iso);

function baseStyle(feature?: GeoJSON.Feature): L.PathOptions {
  const iso = feature?.properties?.iso as string;
  if (currentIso) {
    // Zoomed in: show the selected country as an outline only, fade the rest.
    if (iso === currentIso) return { color: "#1d4ed8", weight: 2, fillOpacity: 0, opacity: 0.9 };
    return { color: "#6b7280", weight: 0.6, fillColor: "#e5e7eb", fillOpacity: 0.55, opacity: 0.6 };
  }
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
  const res = await fetch(`${import.meta.env.BASE_URL}geo/countries.geojson`);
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

// ---------- Country view ----------
function attributionFor(id: string) {
  return configByIso.get(id.split("-")[0])?.attribution;
}

async function loadMountains(iso: string): Promise<Mountain[]> {
  const cached = mountainsByIso.get(iso);
  if (cached) return cached;
  const res = await fetch(`${import.meta.env.BASE_URL}data/${iso}.json`);
  if (!res.ok) throw new Error(`No data file for ${iso}`);
  const list = (await res.json()) as Mountain[];
  mountainsByIso.set(iso, list);
  return list;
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
  const list = await loadMountains(iso);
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
  if (!map.hasLayer(clusterLayer)) map.addLayer(clusterLayer);
  document.body.classList.add("in-country");
  updateTitle();
  renderStatus();
}

function backToWorld() {
  hidePeak({ sync: false });
  closeFilters();
  currentIso = null;
  map.removeLayer(clusterLayer);
  countriesLayer?.setStyle(baseStyle);
  map.flyTo(WORLD_CENTER, WORLD_ZOOM, { duration: 0.8 });
  document.body.classList.remove("in-country");
  updateTitle();
  setStatus("Click a highlighted country to explore its mountains.");
  renderCountries();
  syncUrl("push");
}

function renderMarkers(list: Mountain[]) {
  cluster.clearLayers();
  markerById.clear();
  const markers: L.Marker[] = [];
  for (const m of list) {
    if (!passes(m)) continue;
    const diff = m.difficulty;
    const est = m.contentSource === "generated";
    const marker = L.marker([m.lat, m.lon], { icon: peakIcon(diff, est, isClimbed(m.id)), title: m.name, riseOnHover: true });
    diffOfMarker.set(marker, diff ?? "none");
    marker.bindTooltip(`${m.name} · ${m.heightM} m${est ? " · estimated" : ""}${isClimbed(m.id) ? " · climbed" : ""}`, { direction: "top", offset: [0, -14] });
    marker.on("click", () => showPeak(m, { focus: true }));
    // Spoken name: the icon is re-created each time a cluster opens, so label it on every add.
    marker.on("add", () => marker.getElement()?.setAttribute("aria-label", markerLabel(m)));
    markerById.set(m.id, marker);
    markers.push(marker);
  }
  cluster.addLayers(markers);
  renderStatus();
}

// ---------- Controls ----------
const backBtn = document.getElementById("back") as HTMLButtonElement;
backBtn.addEventListener("click", backToWorld);

initFilters(() => {
  if (currentIso) renderMarkers(mountainsByIso.get(currentIso) ?? []);
  refreshList();
  syncUrl("replace");
});

// Search: searches every country that has data (loaded on first focus).
const searchInput = document.getElementById("search") as HTMLInputElement;
const results = document.getElementById("search-results") as HTMLUListElement;
let allMountains: { m: Mountain; iso: string }[] = [];
let activeIndex = -1;

async function ensureSearchIndex() {
  if (allMountains.length) return;
  for (const c of configs) {
    try {
      const list = await loadMountains(c.iso);
      allMountains.push(...list.map((m) => ({ m, iso: c.iso })));
    } catch {
      /* country listed but not built yet */
    }
  }
}


function updateResults() {
  const q = normalise(searchInput.value);
  results.innerHTML = "";
  activeIndex = -1;
  searchInput.removeAttribute("aria-activedescendant");
  if (q.length < 2) {
    showResults(false);
    return;
  }
  const hits = allMountains
    .filter(({ m }) => normalise(m.name).includes(q))
    .sort((a, b) => {
      const as = normalise(a.m.name).startsWith(q) ? 0 : 1;
      const bs = normalise(b.m.name).startsWith(q) ? 0 : 1;
      return as - bs || b.m.heightM - a.m.heightM;
    })
    .slice(0, 12);
  if (!hits.length) {
    results.innerHTML = `<li class="empty">No mountains match “${esc(searchInput.value)}”</li>`;
  }
  hits.forEach(({ m, iso }, i) => {
    const li = document.createElement("li");
    li.setAttribute("role", "option");
    li.id = `search-opt-${i}`;
    const country = configByIso.get(iso)?.name ?? iso;
    li.innerHTML =
      `<span class="dot ${m.difficulty ?? "none"}" aria-hidden="true"></span>` +
      `<span class="name">${esc(m.name)}<span class="where">${esc(m.region ? `${m.region}, ${country}` : country)}</span></span>` +
      `<span class="meta">${height(m.heightM, m.heightFt)}<span class="df">${m.difficulty ? DIFFICULTY_NAME[m.difficulty] : "Not rated"}</span></span>`;
    li.addEventListener("mousedown", (e) => {
      e.preventDefault();
      void selectMountain(m, iso);
    });
    results.appendChild(li);
  });
  showResults(true);
}

function showResults(on: boolean) {
  results.hidden = !on;
  searchInput.setAttribute("aria-expanded", String(on));
  if (!on) searchInput.removeAttribute("aria-activedescendant");
}

async function selectMountain(m: Mountain, iso: string) {
  showResults(false);
  searchInput.value = m.name;
  searchInput.blur();
  if (currentIso !== iso) await enterCountry(iso, null, { fit: false });
  focusPeak(m, { focus: true });
  syncUrl("push");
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
    if (marker) cluster.zoomToShowLayer(marker, () => undefined);
  });
}

// ---------- Framing the map around the list and panel ----------
const isPhone = () => window.matchMedia("(max-width: 720px)").matches;
const panelEl = document.getElementById("panel")!;
const listEl = document.getElementById("list")!;

/** Space taken by the toolbar, list and panel, so fits and flights land in the part of the map you can see. */
function viewPadding(): { paddingTopLeft: L.PointTuple; paddingBottomRight: L.PointTuple } {
  let top = (document.getElementById("toolbar")?.offsetHeight ?? 0) + 24;
  // offsetWidth, not .hidden: on tablets CSS hides the list while a peak is open.
  const listOpen = listEl.offsetWidth > 0 && currentIso !== null;
  const panelOpen = panelEl.classList.contains("open");
  if (isPhone()) {
    top += statusEl.offsetHeight + 8;
    const sheet = Math.max(panelOpen ? panelEl.offsetHeight : 0, listOpen ? listEl.offsetHeight : 0);
    return { paddingTopLeft: [16, top], paddingBottomRight: [16, (sheet || 40) + 16] };
  }
  return {
    paddingTopLeft: [(listOpen ? listEl.offsetWidth + 12 : 0) + 24, top],
    paddingBottomRight: [(panelOpen ? panelEl.offsetWidth : 0) + 24, 48],
  };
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
  extraRow: (m) => (isClimbed(m.id) ? `<span class="tick" title="Climbed" aria-label="Climbed">✓</span>` : ""),
});
map.on("moveend", () => {
  if (currentIso) refreshList();
});

// ---------- Peak panel + URL ----------
function showPeak(m: Mountain, opts: { push?: boolean; focus?: boolean; keepScroll?: boolean } = {}) {
  currentPeak = m;
  setActive(m.id);
  const order = orderedPeaks();
  const index = order.findIndex((x) => x.id === m.id);
  openPanel(
    m,
    {
      attribution: attributionFor(m.id),
      position: index >= 0 ? { index, total: order.length } : undefined,
      shareUrl: urlFor({ iso: currentIso, peakId: m.id, params: toParams() }),
      headerExtra: climbedControl(m),
    },
    { focus: opts.focus, keepScroll: opts.keepScroll },
  );
  updateTitle();
  if (opts.push !== false) syncUrl("push");
}

function climbedControl(m: Mountain): string {
  const e = climbedEntry(m.id);
  const today = new Date().toISOString().slice(0, 10);
  return (
    `<div class="climbed">` +
    `<button type="button" id="climb-toggle" aria-pressed="${!!e}">${e ? "✓ Climbed" : "Mark as climbed"}</button>` +
    (e
      ? `<label>on <input type="date" id="climb-date" value="${esc(e.date ?? "")}" max="${today}" aria-label="Date climbed (optional)" /></label>`
      : "") +
    `</div>`
  );
}

document.getElementById("panel-body")!.addEventListener("click", (e) => {
  if (!currentPeak || (e.target as HTMLElement).id !== "climb-toggle") return;
  setClimbed(currentPeak, !isClimbed(currentPeak.id));
  showPeak(currentPeak, { push: false, keepScroll: true });
  document.getElementById("climb-toggle")?.focus();
});
document.getElementById("panel-body")!.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (currentPeak && t.id === "climb-date") setClimbedDate(currentPeak.id, t.value);
});

// A tick changes that peak's icon, its list row and the progress count.
window.addEventListener("climbedchange", () => {
  if (!currentIso) return;
  for (const m of mountainsByIso.get(currentIso) ?? []) {
    const marker = markerById.get(m.id);
    if (marker) {
      marker.setIcon(peakIcon(m.difficulty, m.contentSource === "generated", isClimbed(m.id)));
      marker.getElement()?.setAttribute("aria-label", markerLabel(m));
    }
  }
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

function hidePeak(opts: { sync?: boolean } = {}) {
  if (!currentPeak) return closePanel();
  currentPeak = null;
  setActive(null);
  closePanel();
  updateTitle();
  if (opts.sync !== false) syncUrl("push");
}
setPanelHandlers({ onClose: () => hidePeak(), onStep: stepPeak });

window.addEventListener("unitschange", () => {
  if (currentPeak) showPeak(currentPeak, { push: false, keepScroll: true });
  refreshList();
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
    country ? `Map of ${country}'s peaks. The List button gives the same peaks in order.` : "World map. Countries with mountain data are listed beside it.",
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

searchInput.addEventListener("focus", () => void ensureSearchIndex().then(updateResults));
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
  if (e.key === "Escape" && document.activeElement !== searchInput) hidePeak();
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
function flashStatus(text: string) {
  flash = { text, until: Date.now() + 6000 };
  renderStatus();
  setTimeout(renderStatus, 6100);
}

const n = (x: number) => x.toLocaleString("en-GB");

/** "3,000 ft+" or "2,000 m+, 100 m prominence". */
function ruleText(cfg: CountryConfig) {
  return [
    cfg.minHeightFt ? `${n(cfg.minHeightFt)} ft+` : cfg.minHeightM ? `${n(cfg.minHeightM)} m+` : "",
    cfg.minProminenceM ? `${cfg.minProminenceM} m prominence` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

// ---------- World view: countries with data ----------
const countriesList = document.getElementById("countries-list")!;
function renderCountries() {
  countriesList.innerHTML = [...configs]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => {
      const count = mountainsByIso.get(c.iso)?.length ?? c.peakCount;
      const done = climbedInCountry(c.iso);
      const bits = [count != null ? `${n(count)} ${c.groupName ?? "peaks"}` : "", ruleText(c)].filter(Boolean).join(", ");
      return (
        `<li><button type="button" data-iso="${esc(c.iso)}">` +
        `<span class="cn">${esc(c.name)}</span>` +
        `<span class="cr">${esc(bits)}</span>` +
        (done ? `<span class="cd">✓ ${n(done)} climbed</span>` : "") +
        `</button></li>`
      );
    })
    .join("");
}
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
        return `<span title="${n(c)} ${name}"><span class="swatch ${d}" aria-hidden="true"></span>${n(c)}<span class="sr-only"> ${name},</span></span>`;
      })
      .join("")}</span>` +
    (climbedCount(all) ? `<span class="progress" title="Peaks you've climbed in ${esc(cfg.name)}">✓ ${n(climbedCount(all))} of ${n(all.length)} climbed</span>` : "") +
    (shown.length ? `<button type="button" id="zoom-results">Zoom to these</button>` : "");
}
statusEl.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).id === "zoom-results") zoomToResults();
});

document.getElementById("legend")!.innerHTML =
  DIFFICULTIES.map((d) => `<span class="item" title="${DIFFICULTY_LABEL[d]}"><span class="swatch ${d}" aria-hidden="true"></span>${DIFFICULTY_NAME[d]}</span>`).join("") +
  `<span class="item est-item" title="Pale, dashed peaks have no written route: difficulty and route are estimated from map data"><span class="swatch est" aria-hidden="true"></span>Estimated</span>`;


// Expose a tiny hook for automated checks.
(window as unknown as { mountainMap: unknown }).mountainMap = { map, enterCountry, backToWorld, markerById };

updateTitle();
void loadCountries().then(() => {
  if (location.hash) void applyRoute(parseHash());
});
