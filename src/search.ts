// Search box: peaks in every country (from the small index file) and country names, best matches
// first (see searchRank), with the last few peaks picked shown when the box is empty.
import type { CountryConfig, Mountain } from "./types";
import { esc, normalise, miniPhoto, ruleText, readIndex, searchRank } from "./util";
import { height, getUnits } from "./units";
import { chooseRange } from "./list";
import { DIFFICULTY_NAME } from "./icons";

export interface SearchDeps {
  configs: CountryConfig[];
  configByIso: Map<string, CountryConfig>;
  mountainsByIso: Map<string, Mountain[]>;
  currentIso: () => string | null;
  loadMountains: (iso: string) => Promise<Mountain[]>;
  enterCountry: (iso: string, bounds?: null, opts?: { fit?: boolean }) => Promise<void>;
  focusPeak: (m: Mountain, opts?: { focus?: boolean }) => void;
  syncUrl: (mode: "push" | "replace") => void;
  flashStatus: (text: string) => void;
}
let d: SearchDeps;

// Search. Uses data/index.json (one small row per peak, all countries) when the data build provides
// it; otherwise searches country names plus the countries already opened, rather than downloading
// every country's full data.
export const searchInput = document.getElementById("search") as HTMLInputElement;
const results = document.getElementById("search-results") as HTMLUListElement;
results.addEventListener("error", (e) => (e.target as HTMLElement).closest?.(".mini-photo")?.remove(), true);
let activeIndex = -1;

interface IndexRow {
  id: string;
  name: string;
  region?: string;
  iso: string;
  heightM: number;
  heightFt?: number;
  difficulty?: Mountain["difficulty"];
  photo?: Mountain["photo"];
}
let peakIndex: IndexRow[] | null = null;
let indexTried = false;
const normCache = new Map<string, string>();
const norm = (s: string) => {
  let v = normCache.get(s);
  if (v === undefined) normCache.set(s, (v = normalise(s)));
  return v;
};

async function ensureSearchIndex() {
  if (indexTried) return;
  indexTried = true;
  // The compact index (index.v2.json: columns and rows) if the data has it, else the original list of objects.
  for (const file of ["index.v2.json", "index.json"]) {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}data/${file}`);
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok || !type.includes("json")) continue;
      const rows = readIndex(await res.json());
      if (rows.length) {
        peakIndex = rows;
        return;
      }
    } catch {
      /* try the next, or fall back to loaded countries */
    }
  }
}

function peakRows(): IndexRow[] {
  if (peakIndex) return peakIndex;
  const rows: IndexRow[] = [];
  for (const [iso, list] of d.mountainsByIso) for (const m of list) rows.push({ ...m, iso });
  return rows;
}

type Hit =
  | { kind: "country"; iso: string; name: string }
  | { kind: "peak"; row: IndexRow }
  | { kind: "range"; iso: string; name: string; count: number };

/** "over 4000", "4000m+", "above 3,000 ft", "under 1000", "3000-3500": a height filter, in metres. */
export function heightQuery(q: string, imperial: boolean): { min: number; max: number; text: string } | null {
  const s = q.toLowerCase().replace(/,/g, "").trim();
  const num = "(\\d{3,5}(?:\\.\\d+)?)\\s*(m|ft|feet)?";
  const toM = (v: string, u: string | undefined) => {
    const n = Number(v);
    const ft = u ? u !== "m" : imperial;
    return ft ? n * 0.3048 : n;
  };
  let m = s.match(new RegExp(`^(?:over|above|more than|higher than|>)\\s*${num}$`)) ?? s.match(new RegExp(`^${num}\\s*\\+$`));
  if (m) return { min: toM(m[1], m[2]), max: Infinity, text: q };
  m = s.match(new RegExp(`^(?:under|below|less than|lower than|<)\\s*${num}$`));
  if (m) return { min: 0, max: toM(m[1], m[2]), text: q };
  m = s.match(new RegExp(`^${num}\\s*(?:-|–|to)\\s*${num}$`));
  if (m) {
    const a = toM(m[1], m[2] ?? m[4]);
    const b = toM(m[3], m[4] ?? m[2]);
    return { min: Math.min(a, b), max: Math.max(a, b), text: q };
  }
  return null;
}

function updateResults() {
  const q = normalise(searchInput.value);
  results.innerHTML = "";
  activeIndex = -1;
  searchInput.removeAttribute("aria-activedescendant");
  const recent = !q ? recentPeaks() : [];
  if (q.length < 2 && !recent.length) {
    showResults(false);
    return;
  }
  let hits: Hit[];
  const byHeight = !recent.length ? heightQuery(searchInput.value, getUnits() === "imperial") : null;
  if (recent.length) {
    hits = recent.map((row) => ({ kind: "peak", row }));
  } else if (byHeight) {
    // Peaks in a height band: the open country's first, then the rest; highest first.
    const here = d.currentIso();
    const rows = peakRows().filter((r) => r.heightM >= byHeight.min && r.heightM <= byHeight.max);
    rows.sort((a, b) => Number(b.iso === here) - Number(a.iso === here) || b.heightM - a.heightM);
    hits = rows.slice(0, 12).map((row) => ({ kind: "peak", row }));
    const li = document.createElement("li");
    li.className = "empty note";
    li.textContent = rows.length
      ? `${rows.length.toLocaleString("en-GB")} ${rows.length === 1 ? "peak" : "peaks"} ${heightBand(byHeight)}${rows.length > 12 ? ", highest first" : ""}`
      : `No peaks ${heightBand(byHeight)} in the countries searched.`;
    results.appendChild(li);
  } else {
    // Best matches first (see searchRank), then the highest.
    const countries: Hit[] = d.configs
      .map((c) => ({ c, r: searchRank(norm(c.name), q) }))
      .filter((x) => x.r !== null && x.r < 4)
      .sort((a, b) => a.r! - b.r!)
      .slice(0, 3)
      .map(({ c }) => ({ kind: "country", iso: c.iso, name: c.name }));
    // Ranges (the data's regions) whose name matches, with how many peaks they hold.
    const rangeCount = new Map<string, { iso: string; name: string; count: number; r: number }>();
    if (q.length >= 3)
      for (const row of peakRows()) {
        if (!row.region) continue;
        const key = `${row.iso}|${row.region}`;
        const got = rangeCount.get(key);
        if (got) got.count++;
        else {
          const r = searchRank(norm(row.region), q);
          if (r !== null && r < 3) rangeCount.set(key, { iso: row.iso, name: row.region, count: 1, r });
        }
      }
    const rangeHits = [...rangeCount.values()]
      .filter((x) => x.count > 1)
      .sort((a, b) => a.r - b.r || b.count - a.count)
      .slice(0, 2);
    const ranges: Hit[] = rangeHits.map(({ iso, name, count }) => ({ kind: "range", iso, name, count }));
    const scored: { row: IndexRow; r: number }[] = [];
    for (const row of peakRows()) {
      const r = searchRank(norm(row.name), q);
      if (r !== null) scored.push({ row, r });
    }
    // Near-misses only when nothing matches properly.
    const strong = scored.filter((x) => x.r < 4);
    const peaks: Hit[] = (strong.length ? strong : scored)
      .sort((a, b) => a.r - b.r || b.row.heightM - a.row.heightM)
      .slice(0, 12 - countries.length - ranges.length)
      .map(({ row }) => ({ kind: "peak", row }));
    // A range goes above the peaks only when it matches better than any of them ("Cairngorms", not "Matterhorn").
    const bestPeak = scored.reduce((m, x) => Math.min(m, x.r), 9);
    const before = ranges.filter((_, i) => rangeHits[i].r < bestPeak);
    const after = ranges.filter((_, i) => rangeHits[i].r >= bestPeak);
    hits = [...countries, ...before, ...peaks, ...after];
    if (!strong.length && peaks.length) {
      const li = document.createElement("li");
      li.className = "empty note";
      li.textContent = "No exact match. Did you mean:";
      results.appendChild(li);
    }
  }
  if (recent.length) {
    const li = document.createElement("li");
    li.className = "recent-head";
    li.setAttribute("aria-hidden", "true"); // the list itself is named "Recent peaks"
    li.textContent = "Recent";
    results.appendChild(li);
  }
  results.setAttribute("aria-label", recent.length ? "Recent peaks" : "Matching mountains");
  if (!hits.length) {
    results.innerHTML = `<li class="empty">No mountains or countries match “${esc(searchInput.value)}”</li>`;
  }
  hits.forEach((h, i) => {
    const li = document.createElement("li");
    li.setAttribute("role", "option");
    li.id = `search-opt-${i}`;
    if (h.kind === "range") {
      const country = d.configByIso.get(h.iso)?.name ?? h.iso;
      li.innerHTML =
        `<span class="cty" aria-hidden="true">⛰</span>` +
        `<span class="name">${esc(h.name)}<span class="sr-only">, </span><span class="where">Range in ${esc(country)}: ${h.count.toLocaleString("en-GB")} peaks</span></span>`;
    } else if (h.kind === "country") {
      const c = d.configByIso.get(h.iso)!;
      li.innerHTML =
        `<span class="cty" aria-hidden="true">⛰</span>` +
        `<span class="name">${esc(h.name)}<span class="sr-only">, </span><span class="where">Country: ${esc(ruleText(c))}</span></span>`;
    } else {
      const m = h.row;
      const country = d.configByIso.get(m.iso)?.name ?? m.iso;
      li.innerHTML =
        `<span class="dot ${m.difficulty ?? "none"}" aria-hidden="true"></span>` +
        miniPhoto(m.photo ?? d.mountainsByIso.get(m.iso)?.find((x) => x.id === m.id)?.photo) +
        `<span class="name">${esc(m.name)}<span class="sr-only">, </span><span class="where">${esc(m.region ? `${m.region}, ${country}` : country)}</span></span>` +
        `<span class="sr-only">, </span><span class="meta">${height(m.heightM, m.heightFt)}<span class="sr-only">, </span><span class="df">${m.difficulty ? DIFFICULTY_NAME[m.difficulty] : "Not rated"}</span></span>`;
    }
    li.addEventListener("mousedown", (e) => {
      e.preventDefault();
      void selectHit(h);
    });
    results.appendChild(li);
  });
  // Clearing the recent peaks is an option of its own, so the arrow keys and Enter reach it too.
  if (recent.length) {
    const li = document.createElement("li");
    li.setAttribute("role", "option");
    li.id = `search-opt-${hits.length}`;
    li.className = "recent-clear";
    li.textContent = "Clear recent peaks";
    li.addEventListener("mousedown", (e) => {
      e.preventDefault();
      saveRecent([]);
      updateResults();
      if (!recentPeaks().length) showResults(false);
    });
    results.appendChild(li);
  }
  if (!peakIndex && !recent.length) {
    const opened = d.mountainsByIso.size;
    const li = document.createElement("li");
    li.className = "empty note";
    li.textContent = opened
      ? `Searching peaks in the ${opened === 1 ? "country" : `${opened} countries`} you've opened, and all country names.`
      : "Searching country names. Open a country to search its peaks by name.";
    results.appendChild(li);
  }
  showResults(true);
}

async function selectHit(h: Hit) {
  showResults(false);
  searchInput.blur();
  if (h.kind === "range") {
    searchInput.value = "";
    if (d.currentIso() !== h.iso) await d.enterCountry(h.iso);
    chooseRange(h.name);
    d.syncUrl("push");
    return;
  }
  if (h.kind === "country") {
    searchInput.value = "";
    if (d.currentIso() !== h.iso) await d.enterCountry(h.iso);
    d.syncUrl("push");
    return;
  }
  searchInput.value = h.row.name;
  addRecent(h.row);
  const list = await d.loadMountains(h.row.iso);
  const m = list.find((x) => x.id === h.row.id);
  if (!m) return d.flashStatus(`Couldn't find ${h.row.name} in the ${d.configByIso.get(h.row.iso)?.name ?? ""} data.`);
  if (d.currentIso() !== h.row.iso) await d.enterCountry(h.row.iso, null, { fit: false });
  d.focusPeak(m, { focus: true });
  d.syncUrl("push");
}

// The last few peaks picked from search, shown when the empty search box is focused.
const RECENT_KEY = "mountain-map-recent-v1";
function recentPeaks(): IndexRow[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((r) => r && typeof r.id === "string" && typeof r.name === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}
function saveRecent(rows: IndexRow[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(rows));
  } catch {
    /* private mode */
  }
}
function addRecent(r: IndexRow) {
  const { id, name, region, iso, heightM, heightFt, difficulty, photo } = r;
  saveRecent([{ id, name, region, iso, heightM, heightFt, difficulty, photo }, ...recentPeaks().filter((x) => x.id !== id)].slice(0, 5));
}

function showResults(on: boolean) {
  results.hidden = !on;
  searchInput.setAttribute("aria-expanded", String(on));
  if (!on) searchInput.removeAttribute("aria-activedescendant");
}

let blurTimer = 0;
export function initSearch(deps: SearchDeps) {
  d = deps;
  searchInput.addEventListener("focus", () => {
    clearTimeout(blurTimer);
    updateResults(); // recent peaks straight away
    void ensureSearchIndex().then(updateResults);
  });
  searchInput.addEventListener("input", updateResults);
  searchInput.addEventListener("blur", () => {
    // Close a moment later so a click on a result lands first; coming straight back cancels it.
    clearTimeout(blurTimer);
    blurTimer = window.setTimeout(() => showResults(false), 100);
  });
  searchInput.addEventListener("keydown", (e) => {
    const items = [...results.querySelectorAll<HTMLLIElement>("li[role=option]")];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!items.length) return;
      activeIndex = (activeIndex + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      items.forEach((li, i) => {
        li.classList.toggle("active", i === activeIndex);
        li.setAttribute("aria-selected", String(i === activeIndex));
      });
      searchInput.setAttribute("aria-activedescendant", items[activeIndex].id);
      items[activeIndex].scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      const target = items[activeIndex >= 0 ? activeIndex : 0];
      target?.dispatchEvent(new MouseEvent("mousedown"));
    } else if (e.key === "Escape") {
      showResults(false);
    }
  });
}

const heightBand = (b: { min: number; max: number }) =>
  b.max === Infinity ? `over ${height(Math.round(b.min))}` : b.min === 0 ? `under ${height(Math.round(b.max))}` : `from ${height(Math.round(b.min))} to ${height(Math.round(b.max))}`;
