// "Your climbs": totals, progress through each country's list, recent climbs, and a picture to share.
import type { ClimbedEntry } from "./climbed";
import { esc } from "./util";
import { height, climb } from "./units";

export interface CountryProgress {
  iso: string;
  name: string;
  /** e.g. "Munros and Furths"; "peaks" when the country has no name for its list. */
  group: string;
  done: number;
  total: number | null;
}

export interface ClimbsView {
  entries: ClimbedEntry[];
  countries: CountryProgress[];
  /** The normal route's climbing for a peak, where the data has it (and its country is loaded). */
  ascentOf?: (id: string) => number | undefined;
}

/** Climbs grouped by the year of their date, newest year first; undated climbs aren't in any year. */
export function byYear(view: ClimbsView) {
  const years = new Map<string, ClimbedEntry[]>();
  for (const e of view.entries) if (e.date) years.set(e.date.slice(0, 4), [...(years.get(e.date.slice(0, 4)) ?? []), e]);
  return [...years]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([year, list]) => {
      const ascents = list.map((e) => view.ascentOf?.(e.id)).filter((a): a is number => typeof a === "number");
      return {
        year,
        list,
        highest: list.reduce((a, b) => (b.heightM > a.heightM ? b : a)),
        ascent: ascents.reduce((a, b) => a + b, 0),
        ascentKnown: ascents.length,
      };
    });
}

/** The view narrowed to one year's climbs (for the picture); country totals stay whole. */
export function yearView(view: ClimbsView, year: string): ClimbsView {
  const entries = view.entries.filter((e) => e.date?.startsWith(year));
  const done = new Map<string, number>();
  for (const e of entries) done.set(e.iso, (done.get(e.iso) ?? 0) + 1);
  const countries = view.countries.filter((c) => done.has(c.iso)).map((c) => ({ ...c, done: done.get(c.iso)! }));
  return { ...view, entries, countries };
}

const n = (x: number) => x.toLocaleString("en-GB");
const dateText = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export function renderClimbs(el: HTMLElement, view: ClimbsView) {
  const { entries, countries } = view;
  if (!entries.length) {
    el.innerHTML = `<p class="trip-empty">Nothing ticked yet. Open a peak and choose <strong>Mark as climbed</strong>; your list stays in this browser.</p>`;
    return;
  }
  const highest = entries.reduce((a, b) => (b.heightM > a.heightM ? b : a));
  const dated = entries.filter((e) => e.date).sort((a, b) => b.date!.localeCompare(a.date!));
  const first = dated.length ? dated[dated.length - 1] : null;
  // The diary: dated climbs newest first, then undated ones with notes; up to 30.
  const noted = entries.filter((e) => !e.date && (e.note || e.with || e.route)).reverse();
  const recent = (dated.length || noted.length ? [...dated, ...noted] : [...entries].reverse()).slice(0, dated.length || noted.length ? 30 : 8);
  const diary = dated.length > 0 || noted.length > 0;
  const years = byYear(view);
  el.innerHTML =
    `<p class="climbs-big"><strong>${n(entries.length)}</strong> ${entries.length === 1 ? "peak" : "peaks"} climbed` +
    ` in ${n(countries.length)} ${countries.length === 1 ? "country" : "countries"}</p>` +
    `<p class="trip-sum">Highest: ${esc(highest.name)} (${height(highest.heightM)})${first ? `. First logged: ${esc(first.name)}, ${dateText(first.date!)}` : ""}.</p>` +
    `<h3 class="climbs-h">By country</h3><ul class="climbs-progress">` +
    countries
      .map((c) => {
        const label = c.total ? `${n(c.done)} of ${n(c.total)} ${c.group}` : `${n(c.done)} ${c.group}`;
        return (
          `<li><span class="cp-name">${esc(c.name)}</span><span class="cp-count">${esc(label)}</span>` +
          (c.total ? `<progress max="${c.total}" value="${c.done}" aria-label="${esc(`${c.name}: ${label}`)}"></progress>` : "") +
          `</li>`
        );
      })
      .join("") +
    `</ul>` +
    yearsHtml(view, years) +
    `<h3 class="climbs-h">${diary ? "Diary" : "Last ticked"}</h3><ol class="trip-list climbs-recent${diary ? " climbs-diary" : ""}">` +
    recent
      .map((e) => {
        const bits = [height(e.heightM), e.date ? dateText(e.date) : "", e.with ? `<span>with</span> ${esc(e.with)}` : "", e.route ? `<span>by</span> ${esc(e.route)}` : ""].filter(Boolean);
        return (
          `<li><button type="button" class="trip-open" data-id="${esc(e.id)}">${esc(e.name)}<span class="sr-only">, </span>` +
          `<span class="sub">${bits.join(" · ")}</span>` +
          (e.note ? `<span class="sr-only">. </span><span class="diary-note">${esc(e.note)}</span>` : "") +
          `</button></li>`
        );
      })
      .join("") +
    `</ol>` +
    `<div class="trip-actions"><button type="button" data-climbs="show">Show on map</button>` +
    (years.length
      ? `<label class="climbs-year"><span class="sr-only">Picture of </span><select id="climbs-year" aria-label="Picture of"><option value="">All years</option>` +
        years.map((y) => `<option value="${y.year}">${y.year}</option>`).join("") +
        `</select></label>`
      : "") +
    `<button type="button" data-climbs="picture">Share as picture</button></div>`;
}

function yearsHtml(view: ClimbsView, years: ReturnType<typeof byYear>): string {
  if (!years.length) return "";
  const most = Math.max(...years.map((y) => y.list.length));
  const undated = view.entries.filter((e) => !e.date).length;
  return (
    `<h3 class="climbs-h">By year</h3><ul class="climbs-years">` +
    years
      .map((y) => {
        const bits = [
          `<span>${n(y.list.length)} ${y.list.length === 1 ? "peak" : "peaks"}</span>`,
          y.ascentKnown ? `<span>${y.ascentKnown < y.list.length ? `about ${climb(y.ascent)} of climbing for ${y.ascentKnown} of them` : `about ${climb(y.ascent)} of climbing`}</span>` : "",
          `<span>highest ${esc(y.highest.name)} (${height(y.highest.heightM)})</span>`,
        ].filter(Boolean);
        return (
          `<li><span class="cy-year">${y.year}</span><span class="cy-bits">${bits.join(", ")}</span>` +
          `<span class="cy-bar" aria-hidden="true"><span style="width:${Math.max(4, Math.round((100 * y.list.length) / most))}%"></span></span></li>`
        );
      })
      .join("") +
    `</ul>` +
    (undated ? `<p class="hint">${n(undated)} ${undated === 1 ? "climb has" : "climbs have"} no date, so ${undated === 1 ? "isn't" : "aren't"} in any year.</p>` : "")
  );
}

/** A 1200×630 picture of the totals and the top countries, for sharing. */
export async function climbsPicture(view: ClimbsView, siteUrl: string, year?: string): Promise<Blob> {
  if (year) view = yearView(view, year);
  const W = 1200;
  const H = 630;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#bfdbfe");
  sky.addColorStop(1, "#eff6ff");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  // Ridge along the bottom
  g.fillStyle = "#94a3b8";
  g.beginPath();
  g.moveTo(0, H);
  [[0, 560], [150, 500], [260, 540], [420, 450], [560, 520], [700, 470], [860, 540], [1000, 460], [1200, 520], [1200, H]].forEach(([x, y]) => g.lineTo(x, y));
  g.fill();
  const font = (px: number, weight = 400) => `${weight} ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  g.fillStyle = "#0f172a";
  g.font = font(88, 800);
  const total = view.entries.length;
  g.fillText(`${n(total)} ${total === 1 ? "peak" : "peaks"} climbed${year ? ` in ${year}` : ""}`, 72, 150);
  g.font = font(34);
  g.fillStyle = "#1e293b";
  const highest = view.entries.reduce((a, b) => (b.heightM > a.heightM ? b : a));
  g.fillText(`Highest: ${highest.name} (${n(Math.round(highest.heightM))} m)`, 72, 205);
  const top = [...view.countries].sort((a, b) => b.done - a.done).slice(0, 4);
  top.forEach((cp, i) => {
    const y = 270 + i * 58;
    g.font = font(28, 600);
    g.fillStyle = "#0f172a";
    g.fillText(cp.name, 72, y);
    g.font = font(26);
    g.fillStyle = "#334155";
    const label = cp.total ? `${n(cp.done)} of ${n(cp.total)} ${cp.group}` : `${n(cp.done)} ${cp.group}`;
    g.fillText(label, 420, y);
    if (cp.total) {
      g.fillStyle = "#ffffff";
      g.fillRect(820, y - 20, 300, 18);
      g.fillStyle = "#16a34a";
      g.fillRect(820, y - 20, Math.max(4, (300 * cp.done) / cp.total), 18);
    }
  });
  g.font = font(24, 600);
  g.fillStyle = "#ffffff";
  g.fillText(`Mountain Map · ${siteUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}`, 72, H - 36);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("No picture"))), "image/png"));
}
