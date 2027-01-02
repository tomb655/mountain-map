// Right-click or long-press the map: the height at that spot.
import L from "leaflet";
import type { Mountain } from "./types";
import { esc, distanceKm } from "./util";
import { height, distance } from "./units";
import { t } from "./i18n";

// Right-click (or long-press on a phone) anywhere on the map: the height there, from Open-Meteo's
// free elevation service (Copernicus 90 m data), and how far it is from the open peak.
const heightPopup = L.popup({
  className: "height-pop",
  autoPan: false,
  closeButton: true,
});
let heightAsk = 0;
export function initHeightHere(map: L.Map, peak: () => Mountain | null, announce: (text: string) => void) {
  // Long-press on touch screens: not every phone sends contextmenu for it, so watch for a still,
  // single-finger press of 600 ms ourselves. Whichever comes first wins; the other is ignored.
  let lastAt = 0;
  let hold: { id: number; x: number; y: number; timer: number } | null = null;
  const box = map.getContainer();
  const cancel = () => {
    if (hold) clearTimeout(hold.timer);
    hold = null;
  };
  box.addEventListener("pointerdown", (e) => {
    cancel();
    if (e.pointerType !== "touch" || !e.isPrimary || (e.target as HTMLElement).closest(".leaflet-marker-icon, .leaflet-control, .leaflet-popup")) return;
    const { clientX: x, clientY: y, pointerId: id } = e;
    hold = {
      id,
      x,
      y,
      timer: window.setTimeout(() => {
        hold = null;
        // The finger lifting afterwards is a tap on the map, which would close the popup at once.
        const swallow = (ev: MouseEvent) => {
          if (box.contains(ev.target as Node)) {
            ev.stopPropagation();
            ev.preventDefault();
          }
        };
        // Only that tap: stop watching shortly after the finger lifts (some phones send no tap at all).
        addEventListener("click", swallow, true);
        const stop = () => {
          removeEventListener("pointerup", later, true);
          removeEventListener("click", swallow, true);
        };
        const later = () => setTimeout(stop, 400);
        addEventListener("pointerup", later, true);
        setTimeout(stop, 15000);
        const r = box.getBoundingClientRect();
        show(map.containerPointToLatLng(L.point(x - r.left, y - r.top)));
      }, 600),
    };
  });
  box.addEventListener("pointermove", (e) => {
    if (hold && (e.pointerId !== hold.id || Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 8)) cancel();
  });
  for (const ev of ["pointerup", "pointercancel"] as const) box.addEventListener(ev, cancel);
  map.on("zoomstart movestart", cancel);
  map.on("contextmenu", (e: L.LeafletMouseEvent) => show(e.latlng));

  function show(latlng: L.LatLng) {
    if (Date.now() - lastAt < 1000) return;
    lastAt = Date.now();
    const { lat, lng } = latlng;
    const ask = ++heightAsk;
    const open = peak();
    // The popup sits in the map, which the page translator skips, so translate here.
    const away = open ? t(`${distance(distanceKm({ lat, lon: lng }, open))} from ${open.name}`) : "";
    const from = away ? ` · ${esc(away)}` : "";
    heightPopup.setLatLng(latlng).setContent(esc(t("Finding the height here…"))).openOn(map);
    void fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(5)}&longitude=${lng.toFixed(5)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { elevation?: number[] }) => {
        if (ask !== heightAsk) return;
        const m = j.elevation?.[0];
        const known = typeof m === "number" && Number.isFinite(m);
        announce(known ? `${height(Math.round(m))} here${open ? `, ${distance(distanceKm({ lat, lon: lng }, open))} from ${open.name}` : ""}` : "No height known here.");
        heightPopup.setContent(
          known ? `<strong>${height(Math.round(m))}</strong> ${esc(t("here"))}${from}` : esc(t("No height known here.")),
        );
      })
      .catch(() => {
        if (ask !== heightAsk) return;
        announce("Couldn't get the height here.");
        heightPopup.setContent(esc(t("Couldn't get the height here. Check your connection.")));
      });
  }
}
