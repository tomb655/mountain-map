// The trip card: totals, a row per peak (with its day, forecast and the best-day hint) and the
// side-by-side comparison. Loaded the first time the trip opens.
import type { Mountain } from "./types";
import { tripHash, type TripEntry } from "./trip";
import { DIFFICULTY_NAME, GEAR_NAME } from "./icons";
import { esc, distanceKm, maxHoursOf } from "./util";
import { height, distance, climb } from "./units";

export interface TripView {
  /** The peaks in order, with full records where their country has loaded. */
  peaks: (Mountain | TripEntry)[];
  /** A trip opened from someone's link that differs from the one saved here. */
  shared: boolean;
  countryName: (iso: string) => string;
  note?: string;
  /** The planned day of each peak, by id. */
  day?: (id: string) => string | undefined;
  /** The summit forecast for a peak on a day: true good, false poor, undefined not known (yet, or too far ahead). */
  weather?: (m: Mountain, day: string) => boolean | undefined;
  /** The best day in the coming week for a peak, once its forecast is in. */
  best?: (m: Mountain) => { date: string; good: boolean } | undefined;
}

const isFull = (p: Mountain | TripEntry): p is Mountain => "lat" in p;

function hoursText(v: string | undefined): string {
  if (!v) return "";
  return /day|hour|week|min/i.test(v) ? v : v.replace(/^(\d[\d.,–-]*)/, "$1 hours");
}

const dayText = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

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
  const days = [...new Set(peaks.map((p) => view.day?.(p.id)).filter(Boolean))];
  if (days.length > 1) bits.push(`over ${days.length} days`);
  if (hours.length) bits.push(`up to ${Math.round(hours.reduce((a, b) => a + b, 0))} hours on the routes${hours.length < peaks.length ? ` (${hours.length} known)` : ""}`);
  // Each piece in its own span, so the translator can match them one by one.
  return `<p class="trip-sum">${bits.map((b) => `<span>${b}</span>`).join(", ")}.</p>`;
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
    const day = view.day?.(p.id) ?? ("day" in p ? p.day : undefined);
    const wx = day && isFull(p) ? view.weather?.(p, day) : undefined;
    const wxHtml = wx === undefined ? "" : `<span class="trip-wx ${wx ? "good" : "poor"}">${wx ? "Good summit forecast" : "Poor summit forecast"}</span>`;
    // Suggest a better day when none is set, or the one set looks poor and a good one is coming.
    const best = !view.shared && isFull(p) ? view.best?.(p) : undefined;
    const bestHtml =
      best && best.date !== day && (!day || (wx === false && best.good))
        ? `<button type="button" class="trip-best" data-best="${esc(p.id)}" data-date="${best.date}">` +
          `<span>Best day:</span> ${esc(dayText(best.date))}${best.good ? "" : ` <span>(no good day this week)</span>`}` +
          `<span class="sr-only">, </span><span class="use">Use it</span></button>`
        : "";
    const dayHtml = view.shared
      ? day
        ? `<span class="trip-day">${esc(dayText(day))}</span>`
        : ""
      : `<label class="trip-day"><span class="sr-only"><span>Day for</span> ${name}</span><input type="date" data-day="${esc(p.id)}" value="${esc(day ?? "")}" /></label>`;
    return (
      `<li data-id="${esc(p.id)}"><span class="trip-n" aria-hidden="true">${i + 1}</span>` +
      (view.shared ? "" : `<span class="trip-grip" data-grip="${esc(p.id)}" aria-hidden="true" title="Drag to reorder">⋮⋮</span>`) +
      `<span class="trip-main"><button type="button" class="trip-open" data-id="${esc(p.id)}">${name}<span class="sr-only">, </span><span class="sub">${bits.join(" · ")}</span></button>` +
      `<span class="trip-when">${dayHtml}${wxHtml}${bestHtml}</span></span>` +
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
        (view.peaks.some((p) => view.day?.(p.id)) ? `<button type="button" data-trip="ics">Add to calendar</button>` : "") +
        `<button type="button" data-trip="offline">Save for offline</button>` +
        (view.shared ? "" : `<button type="button" data-trip="clear">Clear trip</button>`) +
        `</div>` +
        `<p class="hint" id="trip-offline" aria-live="polite"></p>` +
        `<p class="print-only print-link"><span class="print-qr" data-qr="${esc(location.origin + import.meta.env.BASE_URL + tripHash(peaks.map((p) => p.id), peaks.map((p) => view.day?.(p.id))))}" role="img" aria-label="QR code for this trip"></span>Online: ${esc(location.origin + import.meta.env.BASE_URL + tripHash(peaks.map((p) => p.id), peaks.map((p) => view.day?.(p.id))))}<br>Printed ${esc(new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }))} from Mountain Map. Check each route, conditions and a mountain forecast before you go.</p>`
      : `<p class="trip-empty">No peaks yet. Open a peak and choose <strong>Add to trip</strong> to plan several together, then share them as one link.</p>`);
}

