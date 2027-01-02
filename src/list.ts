// Peak list: the current country's peaks that pass the filters, sortable, with a text filter and an
// "only what's on the map" option. Its order also drives previous/next in the detail panel.
import type L from "leaflet";
import { DIFFICULTIES, type Mountain } from "./types";
import { DIFFICULTY_NAME } from "./icons";
import { passes } from "./filters";
import { esc, normalise, distanceKm, miniPhoto } from "./util";
import { height, distance } from "./units";
import { makeSheet } from "./sheet";

type SortKey = "height" | "name" | "prominence" | "difficulty" | "distance";

/** Your position, once you've chosen "Distance from me" and the browser has allowed it. Never stored. */
let here: { lat: number; lon: number } | null = null;
let locating = false;
let locateError = "";
let locateErrorUntil = 0;
const away = (m: Mountain) => (here ? distanceKm(here, m) : 0);
const SORTS: Record<SortKey, { label: string; cmp: (a: Mountain, b: Mountain) => number }> = {
  height: { label: "Height", cmp: (a, b) => b.heightM - a.heightM },
  name: { label: "Name", cmp: (a, b) => a.name.localeCompare(b.name) },
  prominence: { label: "Prominence", cmp: (a, b) => (b.prominenceM ?? -1) - (a.prominenceM ?? -1) || b.heightM - a.heightM },
  difficulty: {
    label: "Difficulty",
    cmp: (a, b) => rank(a) - rank(b) || b.heightM - a.heightM,
  },
  distance: { label: "Distance from me", cmp: (a, b) => away(a) - away(b) },
};
const rank = (m: Mountain) => (m.difficulty ? DIFFICULTIES.indexOf(m.difficulty) : DIFFICULTIES.length);

const STORE_KEY = "mountain-map-list-v1";
interface Prefs {
  open: boolean;
  sort: SortKey;
  inView: boolean;
}
// Desktop: the list is the sidebar's first tab, so it starts open. Phones: a sheet, so it starts closed.
const prefs: Prefs = { open: !window.matchMedia("(max-width: 720px)").matches, sort: "height", inView: false };
try {
  Object.assign(prefs, JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}"));
  // Don't ask for your location on page load: "Distance from me" must be chosen each visit.
  if (!(prefs.sort in SORTS) || prefs.sort === "distance") prefs.sort = "height";
} catch {
  /* ignore */
}
const save = () => {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(prefs));
  } catch {
    /* private mode */
  }
};

const toggleBtn = document.getElementById("list-btn") as HTMLButtonElement;
const box = document.getElementById("list") as HTMLElement;
const q = document.getElementById("list-q") as HTMLInputElement;
const sortSel = document.getElementById("list-sort") as HTMLSelectElement;
const inViewCb = document.getElementById("list-inview") as HTMLInputElement;
const countEl = document.getElementById("list-count") as HTMLElement;
const rangeSel = document.getElementById("list-range") as HTMLSelectElement;
const rangeRow = document.getElementById("list-range-row") as HTMLElement;
/** The range (region) chosen in the list, or "" for all. Reset when the country changes. */
let range = "";
let onRange: (peaks: Mountain[]) => void = () => undefined;
const ul = document.getElementById("list-items") as HTMLUListElement;

let all: Mountain[] = [];
let shown: Mountain[] = [];
let byId = new Map<string, Mountain>();
let activeId: string | null = null;
let getBounds: () => L.LatLngBounds | null = () => null;
let onSelect: (m: Mountain) => void = () => undefined;
let extraRow: (m: Mountain) => string = () => "";

export function initList(opts: {
  onSelect: (m: Mountain) => void;
  getBounds: () => L.LatLngBounds | null;
  /** Extra HTML at the end of each row (e.g. a climbed tick). */
  extraRow?: (m: Mountain) => string;
  /** A range was chosen: its peaks (to frame on the map). */
  onRange?: (peaks: Mountain[]) => void;
}) {
  if (opts.onRange) onRange = opts.onRange;
  rangeSel.addEventListener("change", () => {
    range = rangeSel.value;
    refreshList();
    const peaks = orderedPeaks();
    if (range && peaks.length) onRange(peaks);
  });
  onSelect = opts.onSelect;
  getBounds = opts.getBounds;
  if (opts.extraRow) extraRow = opts.extraRow;
  sortSel.innerHTML = (Object.keys(SORTS) as SortKey[])
    .map((k) => `<option value="${k}"${k === prefs.sort ? " selected" : ""}>${SORTS[k].label}</option>`)
    .join("");
  inViewCb.checked = prefs.inView;
  // Desktop: the list is the sidebar's base tab, so it is always open (its tab brings it back).
  setOpen(prefs.open || !window.matchMedia("(max-width: 720px)").matches);
  toggleBtn.addEventListener("click", () => setOpen(!prefs.open, true));
  document.getElementById("list-close")!.addEventListener("click", () => setOpen(false, true));
  const sheet = makeSheet(box, document.getElementById("list-grip") as HTMLButtonElement, () => setOpen(false, true));
  toggleBtn.addEventListener("click", () => sheet.reset());
  q.addEventListener("input", refreshList);
  sortSel.addEventListener("change", () => {
    prefs.sort = sortSel.value as SortKey;
    save();
    if (prefs.sort === "distance" && !here) locate();
    refreshList();
  });
  inViewCb.addEventListener("change", () => {
    prefs.inView = inViewCb.checked;
    save();
    refreshList();
  });
  ul.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-id]");
    const m = b && byId.get(b.dataset.id!);
    if (m) onSelect(m);
  });
  // The list is one Tab stop (a roving tabindex): arrow keys, Home/End and Page Up/Down move between rows.
  ul.addEventListener("keydown", (e) => {
    const step: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10, Home: -Infinity, End: Infinity };
    if (!(e.key in step)) return;
    const buttons = [...ul.querySelectorAll<HTMLButtonElement>("button[data-id]")];
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const j = Math.max(0, Math.min(buttons.length - 1, i + step[e.key]));
    e.preventDefault();
    if (j !== i) buttons[j].focus();
  });
  // Pointing at a row lights up its peak on the map (main.ts listens for mm:hover).
  let hoverId: string | null = null;
  const hover = (id: string | null) => {
    if (id === hoverId) return;
    hoverId = id;
    document.dispatchEvent(new CustomEvent("mm:hover", { detail: id }));
  };
  ul.addEventListener("mouseover", (e) => hover((e.target as HTMLElement).closest<HTMLButtonElement>("button[data-id]")?.dataset.id ?? null));
  ul.addEventListener("mouseleave", () => hover(null));
  // A picture that won't load is just left out.
  ul.addEventListener("error", (e) => (e.target as HTMLElement).closest?.(".mini-photo")?.remove(), true);
  ul.addEventListener("focusin", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-id]");
    if (b) setRoving(b);
  });
}

function locate() {
  if (!("geolocation" in navigator)) {
    locateError = "This browser can't share your location.";
    locateErrorUntil = Date.now() + 8000;
    return fallBack();
  }
  locating = true;
  locateError = "";
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      locating = false;
      here = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      refreshList();
    },
    (err) => {
      locating = false;
      locateError =
        err.code === err.PERMISSION_DENIED
          ? "Location not allowed, so the list is sorted by height. Allow location for this site to sort by distance."
          : "Couldn't find your location, so the list is sorted by height.";
      locateErrorUntil = Date.now() + 8000;
      fallBack();
    },
    { maximumAge: 10 * 60 * 1000, timeout: 15000 },
  );
}

/** Open the list sorted by distance from a position already found ("Peaks near me"). */
export function showNearest(pos: { lat: number; lon: number }) {
  here = pos;
  locateError = "";
  prefs.sort = "distance";
  sortSel.value = "distance";
  setOpen(true, true);
  refreshList();
}

function fallBack() {
  prefs.sort = "height";
  sortSel.value = "height";
  save();
  refreshList();
}

function setOpen(open: boolean, remember = false) {
  prefs.open = open;
  if (remember) save();
  box.hidden = !open;
  toggleBtn.setAttribute("aria-expanded", String(open));
  document.body.classList.toggle("list-open", open);
  if (open) refreshList();
}

/**
 * Keyboard route from the map: open the list and focus the row of the listed peak nearest to a point
 * (the map's centre). Returns false if the list has no rows.
 */
export function focusNearest(at: { lat: number; lon: number }): boolean {
  if (box.hidden) setOpen(true, true);
  const rows = [...ul.querySelectorAll<HTMLButtonElement>("button[data-id]")];
  let best: HTMLButtonElement | null = null;
  let bestKm = Infinity;
  for (const b of rows) {
    const m = byId.get(b.dataset.id!);
    if (!m) continue;
    const km = distanceKm(at, m);
    if (km < bestKm) [best, bestKm] = [b, km];
  }
  if (!best) return false;
  best.scrollIntoView({ block: "center" });
  best.focus();
  return true;
}

export function setListData(list: Mountain[]) {
  all = list;
  byId = new Map(list.map((m) => [m.id, m]));
  q.value = "";
  range = "";
  // Ranges (the data's regions), biggest first, for "browse by range".
  const counts = new Map<string, number>();
  for (const m of list) if (m.region) counts.set(m.region, (counts.get(m.region) ?? 0) + 1);
  const ranges = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  rangeRow.hidden = ranges.length < 2;
  rangeSel.innerHTML =
    `<option value="">All ranges (${ranges.length})</option>` +
    ranges.map(([name, n]) => `<option value="${esc(name)}">${esc(name)} (${n.toLocaleString("en-GB")})</option>`).join("");
  refreshList();
}

/** Show one range in the list (from search), as if picked in the Range box, and open the list. */
export function chooseRange(name: string) {
  if (![...rangeSel.options].some((o) => o.value === name)) return;
  rangeSel.value = name;
  rangeSel.dispatchEvent(new Event("change"));
  if (toggleBtn.getAttribute("aria-expanded") !== "true") toggleBtn.click();
}

/** The filtered, sorted peaks (ignoring "on the map" and the text box); used for previous/next. */
export function orderedPeaks(): Mountain[] {
  return all.filter((m) => passes(m) && (!range || m.region === range)).sort(SORTS[prefs.sort].cmp);
}

export function refreshList() {
  if (box.hidden) return;
  const text = normalise(q.value);
  const bounds = prefs.inView ? getBounds() : null;
  const base = orderedPeaks();
  shown = base.filter(
    (m) =>
      (!text || normalise(`${m.name} ${m.region}`).includes(text)) && (!bounds || bounds.contains([m.lat, m.lon])),
  );
  if (locating || (locateError && Date.now() < locateErrorUntil)) {
    countEl.textContent = locating ? "Finding your location…" : locateError;
  } else
  countEl.textContent =
    shown.length === base.length ? `${base.length.toLocaleString("en-GB")} peaks` : `${shown.length.toLocaleString("en-GB")} of ${base.length.toLocaleString("en-GB")} peaks`;
  if (!shown.length) {
    ul.innerHTML = `<li class="empty">${
      !base.length
        ? "No peaks match the filters. Loosen them to see more."
        : prefs.inView && !text
          ? "No peaks in this part of the map. Zoom out or untick “On the map only”."
          : "No peaks match that name."
    }</li>`;
    return;
  }
  const focusId = shown.some((m) => m.id === activeId) ? activeId : shown[0].id;
  const anyPhoto = shown.some((m) => m.photo);
  ul.innerHTML = shown
    .map((m) => {
      const d = m.difficulty ?? "none";
      const est = m.contentSource === "generated" || m.contentSource === "none";
      return (
        `<li><button type="button" data-id="${esc(m.id)}" tabindex="${m.id === focusId ? 0 : -1}"${m.id === activeId ? ' aria-current="true"' : ""}>` +
        `<span class="swatch ${d}${est ? " est-swatch" : ""}" aria-hidden="true"></span>` +
        (miniPhoto(m.photo) || (anyPhoto ? `<span class="mini-photo" aria-hidden="true"></span>` : "")) +
        `<span class="nm"><span class="name">${esc(m.name)}</span><span class="sr-only">, </span><span class="rg">${esc(
          prefs.sort === "distance" && here ? `${distance(away(m))} away, ${m.region}` : m.region,
        )}</span></span>` +
        extraRow(m) +
        `<span class="sr-only">, </span><span class="ht">${height(m.heightM, m.heightFt)}<span class="sr-only">, </span><span class="df">${m.difficulty ? DIFFICULTY_NAME[m.difficulty] : "Not rated"}${est ? " (est.)" : ""}</span></span></button></li>`
      );
    })
    .join("");
}

export function setActive(id: string | null) {
  activeId = id;
  ul.querySelector('[aria-current="true"]')?.removeAttribute("aria-current");
  if (!id) return;
  const b = ul.querySelector<HTMLButtonElement>(`button[data-id="${CSS.escape(id)}"]`);
  if (b) {
    b.setAttribute("aria-current", "true");
    b.scrollIntoView({ block: "nearest" });
    setRoving(b);
  }
}

/** Make this row the list's single Tab stop. */
function setRoving(b: HTMLButtonElement) {
  const prev = ul.querySelector<HTMLButtonElement>('button[data-id][tabindex="0"]');
  if (prev === b) return;
  if (prev) prev.tabIndex = -1;
  b.tabIndex = 0;
}

/** Light up a peak's row while its marker is pointed at (null clears it). */
export function hoverRow(id: string | null) {
  ul.querySelector(".hot")?.classList.remove("hot");
  if (id) ul.querySelector(`button[data-id="${CSS.escape(id)}"]`)?.classList.add("hot");
}
