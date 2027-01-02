// A trip: peaks you've picked to do together, in order, kept in this browser and shared as one link
// ("#/trip?p=id1,id2"). Name, height and country are stored with each id so the card can be drawn
// before every country's data has loaded.
import type { Mountain } from "./types";
import { DIFFICULTY_NAME, GEAR_NAME } from "./icons";
import { esc, distanceKm, maxHoursOf } from "./util";
import { height, distance, climb } from "./units";

export interface TripEntry {
  id: string;
  name: string;
  heightM: number;
  iso: string;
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

/** The link that opens this list of peaks as a trip. */
export const tripHash = (ids: string[]) => `#/trip?p=${ids.map(encodeURIComponent).join(",")}`;

// ---------- The card ----------

export interface TripView {
  /** The peaks in order, with full records where their country has loaded. */
  peaks: (Mountain | TripEntry)[];
  /** A trip opened from someone's link that differs from the one saved here. */
  shared: boolean;
  countryName: (iso: string) => string;
  note?: string;
}

const isFull = (p: Mountain | TripEntry): p is Mountain => "lat" in p;

function hoursText(v: string | undefined): string {
  if (!v) return "";
  return /day|hour|week|min/i.test(v) ? v : v.replace(/^(\d[\d.,–-]*)/, "$1 hours");
}

function summary(view: TripView): string {
  const { peaks } = view;
  if (!peaks.length) return "";
  const countries = [...new Set(peaks.map((p) => view.countryName(p.id.split("-")[0])))];
  const highest = peaks.reduce((a, b) => (b.heightM > a.heightM ? b : a));
  const full = peaks.filter(isFull);
  const hours = full.map((m) => maxHoursOf(m.normalRoute?.typicalHours)).filter((h): h is number => h != null && h < 24);
  const ascents = full.map((m) => m.normalRoute?.ascentM).filter((a): a is number => typeof a === "number");
  const dists = full.map((m) => m.normalRoute?.distanceKm).filter((d): d is number => typeof d === "number");
  const bits = [
    `${peaks.length} ${peaks.length === 1 ? "peak" : "peaks"} in ${countries.join(" and ")}`,
    `highest ${esc(highest.name)} (${height(highest.heightM)})`,
  ];
  if (ascents.length) bits.push(`about ${climb(ascents.reduce((a, b) => a + b, 0))} of climbing${ascents.length < peaks.length ? ` for ${ascents.length} of them` : ""}`);
  if (dists.length) bits.push(`${distance(dists.reduce((a, b) => a + b, 0))} of walking${dists.length < peaks.length ? ` for ${dists.length} of them` : ""}`);
  if (hours.length) bits.push(`up to ${Math.round(hours.reduce((a, b) => a + b, 0))} hours on the routes${hours.length < peaks.length ? ` (${hours.length} known)` : ""}`);
  return `<p class="trip-sum">${bits.join(", ")}.</p>`;
}

/** The trip's peaks side by side: one column each, scrolling sideways when there are many. */
export function compareHtml(peaks: (Mountain | TripEntry)[]): string {
  const full = peaks.filter(isFull);
  if (full.length < 2) return "";
  const dash = `<span aria-label="not known">–</span>`;
  const row = (label: string, cell: (m: Mountain) => string | null | undefined) =>
    `<tr><th scope="row">${label}</th>${full.map((m) => `<td>${cell(m) || dash}</td>`).join("")}</tr>`;
  return (
    `<details class="trip-compare"><summary>Compare side by side</summary><div class="cmp-scroll" tabindex="0" role="region" aria-label="Comparison table">` +
    `<table><thead><tr><td></td>${full.map((m) => `<th scope="col">${esc(m.name)}</th>`).join("")}</tr></thead><tbody>` +
    row("Height", (m) => height(m.heightM, m.heightFt)) +
    row("Prominence", (m) => (m.prominenceM != null ? climb(m.prominenceM) : null)) +
    row("Difficulty", (m) => (m.difficulty ? DIFFICULTY_NAME[m.difficulty] : null)) +
    row("Time", (m) => esc(hoursText(m.normalRoute?.typicalHours))) +
    row("Climb", (m) => (typeof m.normalRoute?.ascentM === "number" ? climb(m.normalRoute.ascentM) : null)) +
    row("Distance", (m) => (typeof m.normalRoute?.distanceKm === "number" ? distance(m.normalRoute.distanceKm) : null)) +
    row("Best months", (m) => esc(m.bestMonths?.join(", "))) +
    row("Specialist gear", (m) => (m.contentSource === "none" ? null : m.gearNeeded?.length ? esc(m.gearNeeded.map((g) => GEAR_NAME[g]).join(", ")) : "None")) +
    `</tbody></table></div></details>`
  );
}

export function renderTrip(el: HTMLElement, view: TripView) {
  const { peaks } = view;
  const title = document.getElementById("trip-title");
  if (title) title.textContent = view.shared ? "Shared trip" : "Your trip";
  const rows = peaks.map((p, i) => {
    const prev = i > 0 ? peaks[i - 1] : null;
    const bits = [height(p.heightM)];
    if (isFull(p)) {
      bits.push(p.difficulty ? DIFFICULTY_NAME[p.difficulty] : "Not rated");
      const t = hoursText(p.normalRoute?.typicalHours);
      if (t) bits.push(t);
      if (prev && isFull(prev)) bits.push(`${distance(distanceKm(prev, p))} from ${esc(prev.name)}`);
    } else bits.push(esc(view.countryName(p.iso)));
    const name = esc(p.name);
    return (
      `<li><span class="trip-n" aria-hidden="true">${i + 1}</span>` +
      `<button type="button" class="trip-open" data-id="${esc(p.id)}">${name}<span class="sr-only">, </span><span class="sub">${bits.join(" · ")}</span></button>` +
      (view.shared
        ? ""
        : `<span class="trip-ctl">` +
          `<button type="button" data-move="-1" data-id="${esc(p.id)}" aria-label="Move ${name} earlier" ${i === 0 ? "disabled" : ""}>↑</button>` +
          `<button type="button" data-move="1" data-id="${esc(p.id)}" aria-label="Move ${name} later" ${i === peaks.length - 1 ? "disabled" : ""}>↓</button>` +
          `<button type="button" data-remove="${esc(p.id)}" aria-label="Remove ${name} from the trip">×</button>` +
          `</span>`) +
      `</li>`
    );
  });
  el.innerHTML =
    (view.shared
      ? `<div class="trip-shared"><p>Someone shared these peaks with you. You already have a different trip saved.</p>` +
        `<button type="button" data-trip="replace">Use this trip instead</button> <button type="button" data-trip="add">Add them to my trip</button></div>`
      : "") +
    (view.note ? `<p class="trip-note" role="status">${esc(view.note)}</p>` : "") +
    (peaks.length
      ? summary(view) +
        `<ol class="trip-list" aria-label="Peaks in order">${rows.join("")}</ol>` +
        compareHtml(peaks) +
        `<div class="trip-actions">` +
        `<button type="button" data-trip="show">Show on map</button>` +
        `<button type="button" data-trip="copy">Copy trip link</button>` +
        `<button type="button" data-trip="print">Print trip</button>` +
        `<button type="button" data-trip="gpx">Download GPX</button>` +
        `<button type="button" data-trip="offline">Save for offline</button>` +
        (view.shared ? "" : `<button type="button" data-trip="clear">Clear trip</button>`) +
        `</div>` +
        `<p class="hint" id="trip-offline" aria-live="polite"></p>` +
        `<p class="print-only print-link"><span class="print-qr" data-qr="${esc(location.origin + import.meta.env.BASE_URL + tripHash(peaks.map((p) => p.id)))}" role="img" aria-label="QR code for this trip"></span>Online: ${esc(location.origin + import.meta.env.BASE_URL + tripHash(peaks.map((p) => p.id)))}<br>Printed ${esc(new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }))} from Mountain Map. Check each route, conditions and a mountain forecast before you go.</p>`
      : `<p class="trip-empty">No peaks yet. Open a peak and choose <strong>Add to trip</strong> to plan several together, then share them as one link.</p>`);
}
