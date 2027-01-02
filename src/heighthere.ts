// Right-click or long-press the map: the height at that spot.
import L from "leaflet";
import type { Mountain } from "./types";
import { esc, distanceKm } from "./util";
import { height, distance } from "./units";

// Right-click (or long-press on a phone) anywhere on the map: the height there, from Open-Meteo's
// free elevation service (Copernicus 90 m data), and how far it is from the open peak.
const heightPopup = L.popup({
  className: "height-pop",
  autoPan: false,
  closeButton: true,
});
let heightAsk = 0;
export function initHeightHere(map: L.Map, peak: () => Mountain | null) {
  map.on("contextmenu", (e: L.LeafletMouseEvent) => {
    const { lat, lng } = e.latlng;
    const ask = ++heightAsk;
    const open = peak();
    const from = open ? ` · ${distance(distanceKm({ lat, lon: lng }, open))} from ${esc(open.name)}` : "";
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
      .catch(
        () =>
          ask === heightAsk && heightPopup.setContent(`<span role="status">Couldn't get the height here. Check your connection.</span>`),
      );
  });
}
