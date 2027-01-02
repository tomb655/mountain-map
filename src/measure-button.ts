// The ruler button by the map controls, and the M shortcut. The measuring itself (measure.ts) loads
// on the first press.
import L from "leaflet";

export function initMeasure(map: L.Map, announce: (text: string) => void) {
  let toggle: Promise<() => void> | null = null;
  const press = () => {
    toggle ??= import("./measure").then((m) => m.createMeasure(map, announce));
    void toggle.then((t) => t());
  };
  const Ruler = L.Control.extend({
    onAdd() {
      const b = L.DomUtil.create("button", "measure-toggle") as HTMLButtonElement;
      b.type = "button";
      b.id = "measure-toggle";
      b.setAttribute("aria-label", "Measure a distance");
      b.title = "Measure a distance (M)";
      b.setAttribute("aria-pressed", "false");
      L.DomEvent.disableClickPropagation(b);
      b.addEventListener("click", press);
      return b;
    },
  });
  new Ruler({ position: "bottomleft" }).addTo(map);
  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented || e.key.toLowerCase() !== "m") return;
    if ((e.target as Element)?.closest?.("input, select, textarea, [contenteditable]")) return;
    e.preventDefault();
    press();
  });
}
