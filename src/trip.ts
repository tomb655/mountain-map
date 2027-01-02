// A trip: peaks you've picked to do together, in order, kept in this browser and shared as one link
// ("#/trip?p=id1,id2"). Name, height and country are stored with each id so the card can be drawn
// before every country's data has loaded.
import type { Mountain } from "./types";

export interface TripEntry {
  id: string;
  name: string;
  heightM: number;
  iso: string;
  /** The day you plan to climb it, YYYY-MM-DD (optional). */
  day?: string;
}

const KEY = "mountain-map-trip-v1";
let entries: TripEntry[] = [];
try {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]");
  if (Array.isArray(saved)) entries = saved.filter((e) => e && typeof e.id === "string" && typeof e.name === "string");
} catch {
  /* ignore a corrupt store */
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(entries));
  } catch {
    /* private mode: the trip lasts for this visit only */
  }
  window.dispatchEvent(new Event("tripchange"));
}

const entryOf = (m: Mountain): TripEntry => ({ id: m.id, name: m.name, heightM: m.heightM, iso: m.id.split("-")[0] });
const dayOf = (id: string) => entries.find((e) => e.id === id)?.day;

export const tripEntries = (): readonly TripEntry[] => entries;
export const inTrip = (id: string) => entries.some((e) => e.id === id);

export function toggleTrip(m: Mountain) {
  entries = inTrip(m.id) ? entries.filter((e) => e.id !== m.id) : [...entries, entryOf(m)];
  save();
}
export function removeFromTrip(id: string) {
  entries = entries.filter((e) => e.id !== id);
  save();
}
export function moveInTrip(id: string, delta: number) {
  const i = entries.findIndex((e) => e.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= entries.length) return;
  const next = [...entries];
  [next[i], next[j]] = [next[j], next[i]];
  entries = next;
  save();
}
/** Drag and drop: put a peak at a new place in the order. */
export function moveTripTo(id: string, to: number) {
  const i = entries.findIndex((e) => e.id === id);
  if (i < 0 || to === i) return;
  const next = entries.filter((e) => e.id !== id);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, entries[i]);
  entries = next;
  save();
}
export function setTripDay(id: string, day: string) {
  const e = entries.find((x) => x.id === id);
  if (!e) return;
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) e.day = day;
  else delete e.day;
  entries = [...entries];
  save();
}
export function clearTrip() {
  entries = [];
  save();
}
/** Replace the trip (a shared one saved as yours), or add the peaks not already in it. */
export function setTrip(list: TripEntry[], mode: "replace" | "add") {
  entries = mode === "replace" ? [...list] : [...entries, ...list.filter((e) => !inTrip(e.id))];
  save();
}
export const entriesFor = (peaks: Mountain[]) => peaks.map(entryOf);
export { dayOf as tripDayOf };

/** The link that opens this list of peaks as a trip. */
/** A trip's link; days go along when any are set ("&d=2027-07-01,,2027-07-02"). */
export const tripHash = (ids: string[], days: (string | undefined)[] = []) =>
  `#/trip?p=${ids.map(encodeURIComponent).join(",")}${days.some(Boolean) ? `&d=${ids.map((_, i) => days[i] ?? "").join(",")}` : ""}`;

// ---------- The card ----------

// Drag a peak by its grip to a new place (the ↑ ↓ buttons do the same from the keyboard).
export function initTripDrag(el: HTMLElement, shared: () => boolean, announce: (text: string) => void) {
  let dragId: string | null = null;
  el.addEventListener("pointerdown", (e) => {
    const grip = (e.target as HTMLElement).closest<HTMLElement>("[data-grip]");
    if (!grip || shared()) return;
    e.preventDefault();
    dragId = grip.dataset.grip!;
    grip.setPointerCapture(e.pointerId);
    grip.closest("li")?.classList.add("dragging");
  });
  el.addEventListener("pointermove", (e) => {
    if (!dragId) return;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLLIElement>(".trip-list > li");
    for (const li of el.querySelectorAll(".trip-list > li.drop-above, .trip-list > li.drop-below"))
      li.classList.remove("drop-above", "drop-below");
    if (over && over.dataset.id !== dragId) {
      const r = over.getBoundingClientRect();
      over.classList.add(e.clientY < r.top + r.height / 2 ? "drop-above" : "drop-below");
    }
  });
  const endDrag = (e: PointerEvent) => {
    if (!dragId) return;
    const id = dragId;
    dragId = null;
    const items = [...el.querySelectorAll<HTMLLIElement>(".trip-list > li")];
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
  el.addEventListener("pointerup", endDrag);
  el.addEventListener("pointercancel", endDrag);
}
