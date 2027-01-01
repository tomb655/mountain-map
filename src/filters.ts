// Filter panel: difficulty, height band (250 m steps), gear carried and route information.
// Difficulty, gear and route choices are remembered between visits; the height band is per country.
import { DIFFICULTIES, GEAR_KEYS, type Difficulty, type GearKey, type Mountain } from "./types";
import { DIFFICULTY_LABEL, DIFFICULTY_NAME, GEAR_NAME } from "./icons";
import { maxHoursOf, isChecked } from "./util";
import { climb as climbText, distance as distanceText } from "./units";
import { WEATHER_DAYS, GOOD, dateOf, weatherChoices, weatherGood, loadWeather, type WeatherDay } from "./weather";
export { maxHoursOf };
import {
  passesClimbed, getClimbedFilter, setClimbedFilter, climbedCount, exportCsv, exportJson, importText, totalClimbed,
  type ClimbedFilter,
} from "./climbed";

export const HEIGHT_STEP = 250;
type DiffKey = Difficulty | "none";
const DIFF_KEYS: DiffKey[] = [...DIFFICULTIES, "none"];

interface State {
  diff: Record<DiffKey, boolean>;
  gear: Record<GearKey, boolean>;
  written: boolean;
  estimated: boolean;
  checked: boolean;
  minM: number; // 0 = no lower limit
  maxM: number; // 0 = no upper limit
  hours: number; // longest typical time there and back, 0 = any
  climb: number; // most ascent on the normal route, metres; 0 = any
  dist: number; // longest normal route, km there and back; 0 = any
  month: number; // 1-12: only peaks whose best months include it; 0 = any
  wx: WeatherDay | ""; // only peaks with a good summit forecast that day; "" = any weather
}

export const HOUR_LIMITS = [3, 5, 7, 9, 12];
export const CLIMB_LIMITS = [500, 800, 1000, 1500, 2000];
export const DIST_LIMITS = [5, 10, 15, 20, 30];
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];



const STORE_KEY = "mountain-map-filters-v1";

function defaults(): State {
  return {
    diff: Object.fromEntries(DIFF_KEYS.map((k) => [k, true])) as Record<DiffKey, boolean>,
    gear: Object.fromEntries(GEAR_KEYS.map((k) => [k, true])) as Record<GearKey, boolean>,
    written: true,
    estimated: true,
    checked: false,
    minM: 0,
    maxM: 0,
    hours: 0,
    climb: 0,
    dist: 0,
    month: 0,
    wx: "",
  };
}

function load(): State {
  const s = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}");
    for (const k of DIFF_KEYS) if (typeof saved.diff?.[k] === "boolean") s.diff[k] = saved.diff[k];
    for (const k of GEAR_KEYS) if (typeof saved.gear?.[k] === "boolean") s.gear[k] = saved.gear[k];
    if (typeof saved.written === "boolean") s.written = saved.written;
    if (typeof saved.estimated === "boolean") s.estimated = saved.estimated;
    if (typeof saved.checked === "boolean") s.checked = saved.checked;
    if (HOUR_LIMITS.includes(saved.hours)) s.hours = saved.hours;
    if (CLIMB_LIMITS.includes(saved.climb)) s.climb = saved.climb;
    if (DIST_LIMITS.includes(saved.dist)) s.dist = saved.dist;
    if (Number.isInteger(saved.month) && saved.month >= 1 && saved.month <= 12) s.month = saved.month;
    if (WEATHER_DAYS.includes(saved.wx)) s.wx = saved.wx;
  } catch {
    /* ignore a corrupt or blocked store */
  }
  return s;
}

const state = load();
const save = () => {
  try {
    const { diff, gear, written, estimated, checked, hours, climb, dist, month, wx } = state;
    localStorage.setItem(STORE_KEY, JSON.stringify({ diff, gear, written, estimated, checked, hours, climb, dist, month, wx }));
  } catch {
    /* private mode */
  }
};

// Whether the open country's data has ascents and distances at all. Where it has none (the light files
// of split countries may not carry them), those limits hide nothing rather than every peak.
let hasClimb = true;
let hasDist = true;

export function passes(m: Mountain): boolean {
  if (!state.diff[m.difficulty ?? "none"]) return false;
  if (state.minM && m.heightM < state.minM) return false;
  if (state.maxM && m.heightM >= state.maxM) return false;
  if (state.hours) {
    const h = maxHoursOf(m.normalRoute?.typicalHours);
    if (h == null || h > state.hours) return false;
  }
  // Peaks whose route has no ascent or distance worked out are hidden under these limits, as for time.
  if (state.climb && hasClimb) {
    const a = m.normalRoute?.ascentM;
    if (a == null || a > state.climb) return false;
  }
  if (state.dist && hasDist) {
    const d = m.normalRoute?.distanceKm;
    if (d == null || d > state.dist) return false;
  }
  if (state.month && !(m.bestMonths ?? []).some((x) => x.slice(0, 3).toLowerCase() === MONTHS[state.month - 1].toLowerCase())) return false;
  for (const g of m.gearNeeded ?? []) if (!state.gear[g]) return false;
  // Until the forecast is in (or if it can't be had), peaks aren't hidden for the weather.
  if (state.wx && weatherGood(m, dateOf(state.wx)) === false) return false;
  const estimated = m.contentSource === "generated" || m.contentSource === "none";
  if (estimated ? !state.estimated : !state.written) return false;
  if (state.checked && !isChecked(m)) return false;
  return passesClimbed(m);
}

/** Number of filters that differ from the defaults (shown on the button). */
function activeCount(): number {
  return (
    DIFF_KEYS.filter((k) => !state.diff[k]).length +
    GEAR_KEYS.filter((k) => !state.gear[k]).length +
    (state.written ? 0 : 1) +
    (state.estimated ? 0 : 1) +
    (state.checked ? 1 : 0) +
    (state.minM ? 1 : 0) +
    (state.maxM ? 1 : 0) +
    (state.hours ? 1 : 0) +
    (state.climb ? 1 : 0) +
    (state.dist ? 1 : 0) +
    (state.month ? 1 : 0) +
    (state.wx ? 1 : 0) +
    (getClimbedFilter() === "all" ? 0 : 1)
  );
}

const btn = document.getElementById("filters-btn") as HTMLButtonElement;
const form = document.getElementById("filters") as HTMLFormElement;
const countBadge = document.getElementById("filters-count") as HTMLElement;
const summary = document.getElementById("filters-summary") as HTMLElement;
const diffBox = document.getElementById("f-difficulty") as HTMLElement;
const gearBox = document.getElementById("f-gear") as HTMLElement;
const minSel = document.getElementById("f-min") as HTMLSelectElement;
const maxSel = document.getElementById("f-max") as HTMLSelectElement;
const writtenCb = document.getElementById("f-written") as HTMLInputElement;
const estimatedCb = document.getElementById("f-estimated") as HTMLInputElement;
const checkedCb = document.getElementById("f-checked") as HTMLInputElement;
const hoursSel = document.getElementById("f-hours") as HTMLSelectElement;
const climbSel = document.getElementById("f-climb") as HTMLSelectElement;
const distSel = document.getElementById("f-dist") as HTMLSelectElement;
const monthSel = document.getElementById("f-month") as HTMLSelectElement;
const wxSel = document.getElementById("f-wx") as HTMLSelectElement;
const wxNote = document.getElementById("f-wx-note") as HTMLElement;
let wxStatus: "idle" | "loading" | "failed" = "idle";

let list: Mountain[] = [];
let onChange: () => void = () => undefined;

const fmt = (n: number) => n.toLocaleString("en-GB");
const ft = (m: number) => fmt(Math.round(m / 0.3048 / 10) * 10);

function buildStatic() {
  diffBox.innerHTML = DIFF_KEYS.map(
    (k) =>
      `<label title="${k === "none" ? "No difficulty worked out yet" : DIFFICULTY_LABEL[k]}"><input type="checkbox" data-diff="${k}" ${state.diff[k] ? "checked" : ""}/>` +
      `<span class="swatch ${k}"></span>${k === "none" ? "Not rated yet" : DIFFICULTY_NAME[k]}<span class="sr-only">, </span><span class="n" data-n-diff="${k}"></span><span class="sr-only"> peaks</span></label>`,
  ).join("");
  gearBox.innerHTML = GEAR_KEYS.map(
    (k) =>
      `<label><input type="checkbox" data-gear="${k}" ${state.gear[k] ? "checked" : ""}/>${GEAR_NAME[k]}<span class="sr-only">, </span><span class="n" data-n-gear="${k}"></span></label>`,
  ).join("");
  writtenCb.checked = state.written;
  estimatedCb.checked = state.estimated;
  checkedCb.checked = state.checked;
  const thisMonth = new Date().getMonth() + 1;
  hoursSel.innerHTML =
    `<option value="0">Any length</option>` +
    HOUR_LIMITS.map((h) => `<option value="${h}"${state.hours === h ? " selected" : ""}>Up to ${h} hours</option>`).join("");
  climbSel.innerHTML =
    `<option value="0">Any climb</option>` +
    CLIMB_LIMITS.map((c) => `<option value="${c}"${state.climb === c ? " selected" : ""}>Up to ${climbText(c)}</option>`).join("");
  distSel.innerHTML =
    `<option value="0">Any distance</option>` +
    DIST_LIMITS.map((d) => `<option value="${d}"${state.dist === d ? " selected" : ""}>Up to ${distanceText(d)}</option>`).join("");
  monthSel.innerHTML =
    `<option value="0">Any month</option>` +
    `<option value="${thisMonth}"${state.month === thisMonth ? " selected" : ""}>This month (${MONTH_NAMES[thisMonth - 1]})</option>` +
    MONTH_NAMES.map((name, i) => (i + 1 === thisMonth ? "" : `<option value="${i + 1}"${state.month === i + 1 ? " selected" : ""}>${name}</option>`)).join("");
  const choices = weatherChoices();
  // A day offered under another name (on a Friday, Saturday is "tomorrow") is kept as that choice.
  if (state.wx && !choices.some((c) => c.day === state.wx)) {
    const want = dateOf(state.wx);
    state.wx = choices.find((c) => dateOf(c.day) === want)?.day ?? "";
  }
  wxSel.innerHTML =
    `<option value="">Any weather</option>` +
    choices.map((c) => `<option value="${c.day}"${state.wx === c.day ? " selected" : ""}>${c.label}</option>`).join("");
  for (const r of form.querySelectorAll<HTMLInputElement>('input[name="climbed"]')) r.checked = r.value === getClimbedFilter();
}

/** Rebuild the height options for the current country: 250 m steps covering its range. */
function buildHeights() {
  const heights = list.map((m) => m.heightM);
  const lo = Math.floor(Math.min(...heights) / HEIGHT_STEP) * HEIGHT_STEP;
  const hi = Math.ceil(Math.max(...heights) / HEIGHT_STEP) * HEIGHT_STEP;
  const steps: number[] = [];
  for (let h = lo + HEIGHT_STEP; h < hi; h += HEIGHT_STEP) steps.push(h);
  const opt = (v: number, label: string, sel: boolean) => `<option value="${v}"${sel ? " selected" : ""}>${label}</option>`;
  minSel.innerHTML = opt(0, "lowest", !state.minM) + steps.map((h) => opt(h, `${fmt(h)} m (${ft(h)} ft)`, state.minM === h)).join("");
  maxSel.innerHTML = opt(0, "highest", !state.maxM) + steps.map((h) => opt(h, `${fmt(h)} m (${ft(h)} ft)`, state.maxM === h)).join("");
}

const isPhone = () => window.matchMedia("(max-width: 720px)").matches;

function refresh() {
  const shown = list.filter(passes).length;
  summary.textContent = `Showing ${fmt(shown)} of ${fmt(list.length)}`;
  document.getElementById("filters-done")!.textContent = list.length
    ? shown === 0
      ? "No peaks match"
      : `Show ${fmt(shown)} peak${shown === 1 ? "" : "s"}`
    : "Done";
  const n = activeCount();
  countBadge.hidden = n === 0;
  countBadge.textContent = String(n);
  // Counts next to each option, out of the whole country.
  for (const k of DIFF_KEYS) {
    const el = diffBox.querySelector<HTMLElement>(`[data-n-diff="${k}"]`);
    const c = list.filter((m) => (m.difficulty ?? "none") === k).length;
    if (el) el.textContent = fmt(c);
    el?.parentElement?.toggleAttribute("hidden", k === "none" && c === 0);
  }
  for (const k of GEAR_KEYS) {
    const el = gearBox.querySelector<HTMLElement>(`[data-n-gear="${k}"]`);
    if (el) el.textContent = `${fmt(list.filter((m) => m.gearNeeded?.includes(k)).length)} need it`;
  }
  const noTime = list.filter((m) => maxHoursOf(m.normalRoute?.typicalHours) == null).length;
  const noClimb = state.climb && hasClimb ? list.filter((m) => m.normalRoute?.ascentM == null).length : 0;
  const noDist = state.dist && hasDist ? list.filter((m) => m.normalRoute?.distanceKm == null).length : 0;
  const unavailable = [state.climb && !hasClimb ? "Climb" : "", state.dist && !hasDist ? "Distance" : ""].filter(Boolean);
  const missing = [
    state.hours && noTime ? `${fmt(noTime)} with no time` : "",
    noClimb ? `${fmt(noClimb)} with no climb` : "",
    noDist ? `${fmt(noDist)} with no distance` : "",
  ].filter(Boolean);
  const checkedHere = list.filter(isChecked).length;
  document.getElementById("f-checked-note")!.textContent = !list.length
    ? ""
    : checkedHere
      ? `${fmt(checkedHere)} ${checkedHere === 1 ? "route" : "routes"} in this country checked so far.`
      : "No routes in this country have been checked yet.";
  document.getElementById("f-hours-note")!.textContent = [
    missing.length ? `Peaks ${missing.join(", ")} worked out yet are hidden.` : "",
    unavailable.length ? `${unavailable.join(" and ")} ${unavailable.length > 1 ? "aren't" : "isn't"} in this country's data yet, so ${unavailable.length > 1 ? "they don't" : "it doesn't"} hide any peaks.` : "",
  ].filter(Boolean).join(" ");
  wxNote.textContent = !state.wx
    ? `Dry and not too windy at the summit: no rain, snow, fog or storms forecast, at most a ${GOOD.maxRainChance}% chance of any, and gusts under ${GOOD.maxGustKmh} km/h. A computer forecast, not a mountain forecast.`
    : wxStatus === "loading"
      ? "Checking the forecast…"
      : wxStatus === "failed"
        ? "Couldn't get the forecast, so no peaks are hidden for the weather. Check your connection and try again."
        : `${fmt(list.filter((m) => weatherGood(m, dateOf(state.wx as WeatherDay)) === false).length)} peaks hidden for bad weather. A computer forecast: check a mountain forecast before you go.`;
  const done = climbedCount(list);
  form.querySelector('[data-n-climbed="climbed"]')!.textContent = fmt(done);
  form.querySelector('[data-n-climbed="todo"]')!.textContent = fmt(list.length - done);
  (document.getElementById("climbed-csv") as HTMLButtonElement).disabled = totalClimbed() === 0;
  (document.getElementById("climbed-json") as HTMLButtonElement).disabled = totalClimbed() === 0;
}

function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function initClimbedTools() {
  const msg = document.getElementById("climbed-msg")!;
  const file = document.getElementById("climbed-file") as HTMLInputElement;
  const stamp = () => new Date().toISOString().slice(0, 10);
  document.getElementById("climbed-csv")!.addEventListener("click", () => download(`climbed-peaks-${stamp()}.csv`, "text/csv", exportCsv()));
  document.getElementById("climbed-json")!.addEventListener("click", () => download(`climbed-peaks-${stamp()}.json`, "application/json", exportJson()));
  document.getElementById("climbed-import")!.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      const added = importText(await f.text());
      msg.textContent = added ? `Added ${fmt(added)} climbed ${added === 1 ? "peak" : "peaks"} from ${f.name}.` : `No new peaks in ${f.name}: they're all on your list already.`;
    } catch {
      msg.textContent = `Couldn't read ${f.name}. Import a CSV or JSON file exported from Mountain Map.`;
    }
    file.value = "";
  });
  // Ticking a peak changes the counts, and what passes when showing only climbed or not-yet peaks.
  window.addEventListener("climbedchange", () => {
    refresh();
    if (getClimbedFilter() !== "all") onChange();
  });
}

function changed() {
  save();
  refresh();
  onChange();
  checkWeather();
}

export function initFilters(cb: () => void) {
  onChange = cb;
  buildStatic();
  initClimbedTools();
  window.addEventListener("unitschange", () => {
    buildStatic(); // climb and distance choices are labelled in the chosen units
    refresh();
  });
  btn.addEventListener("click", () => {
    const open = form.hidden;
    form.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    // On phones the filters fill the screen: start at the top, with focus inside.
    if (open && isPhone()) {
      form.scrollTop = 0;
      (document.getElementById("filters-close") as HTMLButtonElement).focus();
    }
  });
  const closeAndReturn = () => {
    closeFilters();
    btn.focus();
  };
  document.getElementById("filters-close")!.addEventListener("click", closeAndReturn);
  document.getElementById("filters-done")!.addEventListener("click", closeAndReturn);
  document.addEventListener("click", (e) => {
    if (!form.hidden && !form.contains(e.target as Node) && !btn.contains(e.target as Node)) {
      form.hidden = true;
      btn.setAttribute("aria-expanded", "false");
    }
  });
  form.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (t instanceof HTMLInputElement && t.dataset.diff) state.diff[t.dataset.diff as DiffKey] = t.checked;
    else if (t instanceof HTMLInputElement && t.dataset.gear) state.gear[t.dataset.gear as GearKey] = t.checked;
    else if (t instanceof HTMLInputElement && t.name === "climbed") setClimbedFilter(t.value as ClimbedFilter);
    else if (t === writtenCb) state.written = writtenCb.checked;
    else if (t === hoursSel) state.hours = Number(hoursSel.value);
    else if (t === climbSel) state.climb = Number(climbSel.value);
    else if (t === distSel) state.dist = Number(distSel.value);
    else if (t === monthSel) state.month = Number(monthSel.value);
    else if (t === wxSel) state.wx = wxSel.value as WeatherDay | "";
    else if (t === estimatedCb) state.estimated = estimatedCb.checked;
    else if (t === checkedCb) state.checked = checkedCb.checked;
    else if (t === minSel || t === maxSel) {
      state.minM = Number(minSel.value);
      state.maxM = Number(maxSel.value);
      // Keep the band the right way round.
      if (state.minM && state.maxM && state.maxM <= state.minM) {
        if (t === minSel) state.maxM = 0;
        else state.minM = 0;
        buildHeights();
      }
    }
    changed();
  });
  form.addEventListener("submit", (e) => e.preventDefault());
  // Escape closes the filters and puts focus back on their button.
  form.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    closeFilters();
    btn.focus();
  });
  document.getElementById("filters-reset")!.addEventListener("click", () => resetFilters());
}

/** Called when a country opens: new height range, height band cleared. */
export function setCountry(mountains: Mountain[]) {
  list = mountains;
  hasClimb = mountains.some((m) => m.normalRoute?.ascentM != null);
  hasDist = mountains.some((m) => m.normalRoute?.distanceKm != null);
  state.minM = 0;
  state.maxM = 0;
  buildHeights();
  refresh();
  checkWeather();
}

/** With a weather filter on, fetch the forecast for this country's peaks, then re-filter. */
function checkWeather() {
  if (!state.wx || !list.length) return;
  const forList = list;
  wxStatus = "loading";
  refresh();
  loadWeather(list).then(
    () => {
      wxStatus = "idle";
    },
    () => {
      wxStatus = "failed";
    },
  ).finally(() => {
    if (forList !== list) return;
    refresh();
    onChange();
  });
}

export function resetFilters() {
  Object.assign(state, defaults());
  setClimbedFilter("all");
  buildStatic();
  buildHeights();
  changed();
}

/**
 * Filters as URL parameters; only what differs from the defaults is written.
 *   d=easy,moderate      difficulties shown (incl. "none")
 *   nogear=rope,crampons gear not carried
 *   min=2500&max=3500    height band in metres
 *   routes=written|estimated  only one kind of route information
 *   checked=1                 only routes checked by the site owner
 */
export function toParams(): URLSearchParams {
  const p = new URLSearchParams();
  const shown = DIFF_KEYS.filter((k) => state.diff[k]);
  if (shown.length !== DIFF_KEYS.length) p.set("d", shown.join(",") || "-");
  const noGear = GEAR_KEYS.filter((k) => !state.gear[k]);
  if (noGear.length) p.set("nogear", noGear.join(","));
  if (state.minM) p.set("min", String(state.minM));
  if (state.maxM) p.set("max", String(state.maxM));
  if (state.hours) p.set("hours", String(state.hours));
  if (state.climb) p.set("climb", String(state.climb));
  if (state.dist) p.set("dist", String(state.dist));
  if (state.month) p.set("month", MONTHS[state.month - 1].toLowerCase());
  if (state.wx) p.set("wx", state.wx);
  if (state.written !== state.estimated) p.set("routes", state.written ? "written" : state.estimated ? "estimated" : "none");
  else if (!state.written) p.set("routes", "none");
  if (state.checked) p.set("checked", "1");
  return p;
}

/** Apply filters from URL parameters (missing = default). Not saved, so a shared link doesn't overwrite your own choices until you change something. */
export function fromParams(p: URLSearchParams) {
  const before = JSON.stringify(state);
  const next = defaults();
  const d = p.get("d");
  if (d !== null) {
    const on = new Set(d.split(","));
    for (const k of DIFF_KEYS) next.diff[k] = on.has(k);
  }
  for (const g of (p.get("nogear") ?? "").split(",")) if ((GEAR_KEYS as string[]).includes(g)) next.gear[g as GearKey] = false;
  const snap = (v: string | null) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.round(n / HEIGHT_STEP) * HEIGHT_STEP : 0;
  };
  next.minM = snap(p.get("min"));
  next.maxM = snap(p.get("max"));
  if (next.minM && next.maxM && next.maxM <= next.minM) next.maxM = 0;
  const hours = Number(p.get("hours"));
  if (HOUR_LIMITS.includes(hours)) next.hours = hours;
  const climb = Number(p.get("climb"));
  if (CLIMB_LIMITS.includes(climb)) next.climb = climb;
  const dist = Number(p.get("dist"));
  if (DIST_LIMITS.includes(dist)) next.dist = dist;
  const month = MONTHS.findIndex((x) => x.toLowerCase() === (p.get("month") ?? "").slice(0, 3).toLowerCase());
  if (month >= 0) next.month = month + 1;
  const wx = p.get("wx") as WeatherDay;
  if (WEATHER_DAYS.includes(wx)) next.wx = wx;
  const routes = p.get("routes");
  if (routes === "written") next.estimated = false;
  else if (routes === "estimated") next.written = false;
  else if (routes === "none") next.written = next.estimated = false;
  next.checked = p.get("checked") === "1";
  Object.assign(state, next);
  if (JSON.stringify(state) === before) return;
  buildStatic();
  if (list.length) buildHeights();
  refresh();
  onChange();
  checkWeather();
}

export function closeFilters() {
  form.hidden = true;
  btn.setAttribute("aria-expanded", "false");
}
