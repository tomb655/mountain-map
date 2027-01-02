// Measure a distance: the ruler button by the map controls (or M; see measure-button.ts). While it's on, each click on the map
// adds a point; a card shows the distance, and the climb up and down along the line from Open-Meteo's
// free elevation service (up to 100 heights along it, one request). Esc or Done ends it.
import L from "leaflet";
import { distanceKm } from "./util";
import { height, distance } from "./units";
import { profileHtml } from "./profile";

const SAMPLES = 100;

/** Loaded on the first press of the ruler (see measure-button.ts); returns the on/off switch. */
export function createMeasure(map: L.Map, announce: (text: string) => void): () => void {
  const points: L.LatLng[] = [];
  const layer = L.layerGroup();
  let on = false;
  let ask = 0;
  let heights: { key: string; up: number; down: number; line: [number, number, number][] } | null = null;

  const button = () => document.getElementById("measure-toggle")!;

  const card = document.createElement("div");
  card.id = "measure-card";
  card.className = "measure-card";
  card.setAttribute("role", "group");
  card.setAttribute("aria-label", "Measure");
  card.hidden = true;
  card.innerHTML =
    `<p class="measure-out" aria-live="polite"></p>` +
    `<div class="measure-chart"></div>` +
    `<div class="measure-btns"><button type="button" data-m="undo">Undo</button><button type="button" data-m="clear">Clear</button>` +
    `<button type="button" data-m="done" class="primary">Done</button></div>`;
  document.body.appendChild(card);
  const out = card.querySelector<HTMLElement>(".measure-out")!;
  const chart = card.querySelector<HTMLElement>(".measure-chart")!;
  card.addEventListener("click", (e) => {
    const act = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-m]")?.dataset.m;
    if (act === "undo") points.pop();
    if (act === "clear") points.length = 0;
    if (act === "done") return stop();
    draw();
  });

  function start() {
    on = true;
    button().setAttribute("aria-pressed", "true");
    document.body.classList.add("measuring");
    layer.addTo(map);
    card.hidden = false;
    map.doubleClickZoom.disable();
    draw();
    announce("Measuring: click the map to add points.");
  }
  function stop() {
    on = false;
    points.length = 0;
    heights = null;
    layer.clearLayers().remove();
    button().setAttribute("aria-pressed", "false");
    document.body.classList.remove("measuring");
    card.hidden = true;
    map.doubleClickZoom.enable();
  }

  map.on("click", (e: L.LeafletMouseEvent) => {
    if (!on) return;
    points.push(e.latlng);
    draw();
  });
  // A click on a peak marker while measuring (see markers.ts).
  document.addEventListener("mm:measure-point", (e) => {
    if (!on) return;
    points.push((e as CustomEvent<L.LatLng>).detail);
    draw();
  });
  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if ((e.target as Element)?.closest?.("input, select, textarea, [contenteditable]")) return;
    if (e.key === "Escape" && on) {
      e.preventDefault();
      e.stopImmediatePropagation();
      stop();
      button().focus();
    }
  }, true);

  const km = () => points.slice(1).reduce((s, p, i) => s + distanceKm({ lat: points[i].lat, lon: points[i].lng }, { lat: p.lat, lon: p.lng }), 0);

  function draw() {
    layer.clearLayers();
    if (points.length > 1) L.polyline(points, { color: "#db2777", weight: 3, dashArray: "2 6", lineCap: "round", interactive: false }).addTo(layer);
    for (const p of points) L.circleMarker(p, { radius: 4, color: "#db2777", weight: 2, fillColor: "#fff", fillOpacity: 1, interactive: false }).addTo(layer);
    chart.innerHTML = "";
    if (points.length < 2) {
      out.textContent = points.length ? "Click the next point." : "Click the map to add points.";
      return;
    }
    const d = distance(km());
    const key = points.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join(";");
    const climb = heights?.key === key ? ` · ↑ ${height(Math.round(heights.up))} ↓ ${height(Math.round(heights.down))}` : "";
    out.textContent = `${d}${climb}`;
    // The same up-and-down chart as a peak's route, once the heights are in.
    if (heights?.key === key) chart.innerHTML = profileHtml(heights.line, { measured: true });
    if (heights?.key !== key) void loadHeights(key);
  }

  /** Heights at evenly spaced points along the line, then the sum of the rises and of the falls. */
  async function loadHeights(key: string) {
    const mine = ++ask;
    await new Promise((r) => setTimeout(r, 300)); // wait for clicking to pause
    if (mine !== ask) return;
    const total = km();
    const pts: L.LatLng[] = [];
    for (let i = 0; i < SAMPLES; i++) pts.push(along(total * (i / (SAMPLES - 1))));
    try {
      const q = `latitude=${pts.map((p) => p.lat.toFixed(5)).join(",")}&longitude=${pts.map((p) => p.lng.toFixed(5)).join(",")}`;
      const r = await fetch(`https://api.open-meteo.com/v1/elevation?${q}`);
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { elevation?: number[] };
      if (mine !== ask || !j.elevation?.length) return;
      let up = 0;
      let down = 0;
      j.elevation.slice(1).forEach((h, i) => {
        const dh = h - j.elevation![i];
        if (dh > 0) up += dh;
        else down -= dh;
      });
      heights = { key, up, down, line: pts.map((p, i) => [p.lat, p.lng, j.elevation![i]] as [number, number, number]) };
      draw();
      announce(out.textContent ?? "");
    } catch {
      /* the distance stands on its own */
    }
  }

  /** The point a given distance along the line. */
  function along(target: number): L.LatLng {
    let gone = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const leg = distanceKm({ lat: a.lat, lon: a.lng }, { lat: b.lat, lon: b.lng });
      if (gone + leg >= target || i === points.length - 1) {
        const f = leg ? Math.min(1, Math.max(0, (target - gone) / leg)) : 0;
        return L.latLng(a.lat + (b.lat - a.lat) * f, a.lng + (b.lng - a.lng) * f);
      }
      gone += leg;
    }
    return points[0];
  }
  return () => (on ? stop() : start());
}
