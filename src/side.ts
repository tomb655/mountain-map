// Desktop sidebar: the list, filters, open peak, trip and climbs share one column, and the tabs pick
// which shows. Each part keeps its own open/close code; this only watches what is open and shows the
// one opened last. On phones the sidebar is not a box (display: contents) and the parts are sheets.

const side = document.getElementById("side") as HTMLElement;
type Pane = "list" | "filters" | "peak" | "trip" | "climbs";
const els: Record<Pane, HTMLElement> = {
  list: document.getElementById("list")!,
  filters: document.getElementById("filters")!,
  peak: document.getElementById("panel")!,
  trip: document.getElementById("trip")!,
  climbs: document.getElementById("climbs")!,
};
const tabs: Partial<Record<Pane, HTMLButtonElement>> = {
  list: document.getElementById("list-btn") as HTMLButtonElement,
  filters: document.getElementById("filters-btn") as HTMLButtonElement,
  peak: document.getElementById("peak-tab") as HTMLButtonElement,
  trip: document.getElementById("trip-btn") as HTMLButtonElement,
  climbs: document.getElementById("climbs-tab") as HTMLButtonElement,
};
const peakTab = tabs.peak!;
const climbsTab = tabs.climbs!;

const inCountry = () => document.body.classList.contains("in-country");
// The list and filters belong to a country: in the world view they stay out of the way even if open.
const isPhone = () => window.matchMedia("(max-width: 720px)").matches;

// Phones: the list and peak sheets carry their own List | Filters | Peak tabs along the top.
const sheetTabs: HTMLElement[] = [els.list, els.peak].map((sheet) => {
  const bar = document.createElement("div");
  bar.className = "sheet-tabs";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "Show");
  bar.innerHTML =
    `<button type="button" data-go="list">List</button>` +
    `<button type="button" data-go="filters">Filters</button>` +
    `<button type="button" data-go="peak" hidden></button>`;
  sheet.querySelector(".grip")!.after(bar);
  bar.addEventListener("click", (e) => {
    const p = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-go]")?.dataset.go as Pane | undefined;
    if (!p) return;
    if (isOpen(p)) front(p);
    else tabs[p]!.click();
  });
  return bar;
});

// Desktop: come back to the Filters tab if that is where you left off.
const TAB_KEY = "mountain-map-side-v1";
let saved = "";
try {
  saved = localStorage.getItem(TAB_KEY) ?? "";
} catch {
  /* private mode */
}
function remember(p: Pane) {
  if (p === saved) return;
  saved = p;
  try {
    localStorage.setItem(TAB_KEY, p);
  } catch {
    /* private mode */
  }
}

const isOpen = (p: Pane) =>
  p === "peak" ? els.peak.classList.contains("open") : !els[p].hidden && (inCountry() || (p !== "list" && p !== "filters"));
/** Most recently opened first. */
let order: Pane[] = [];

function sync() {
  const panes = Object.keys(els) as Pane[];
  for (const p of panes) {
    const open = isOpen(p);
    if (open && !order.includes(p)) order.unshift(p);
    if (!open) order = order.filter((x) => x !== p);
  }
  const top = order[0];
  side.dataset.tab = top ?? (inCountry() ? "none" : "countries");
  for (const p of panes) tabs[p]?.classList.toggle("current", p === top);
  for (const p of panes) tabs[p]?.setAttribute("aria-current", String(p === top));
  // The peak tab carries the open peak's name; climbs gets a tab only while open.
  const title = document.getElementById("panel-title")?.textContent ?? "";
  peakTab.hidden = !isOpen("peak");
  peakTab.textContent = title;
  peakTab.title = title;
  climbsTab.hidden = !isOpen("climbs");
  for (const bar of sheetTabs) {
    for (const b of bar.querySelectorAll<HTMLButtonElement>("button")) {
      const p = b.dataset.go as Pane;
      b.setAttribute("aria-current", String(p === top));
      if (p === "peak") {
        b.hidden = !isOpen("peak");
        b.textContent = title;
      }
    }
  }
  if (inCountry() && (top === "list" || top === "filters") && !isPhone()) remember(top);
}

/** Bring an open pane to the front. */
function front(p: Pane) {
  order = [p, ...order.filter((x) => x !== p)];
  sync();
}

// A tab whose pane is already open brings it forward (or does nothing if it is in front) instead of
// closing it: tabs pick, the × closes. Capture phase, so the parts' own toggles don't see the click.
for (const p of Object.keys(tabs) as Pane[]) {
  tabs[p]!.addEventListener(
    "click",
    (e) => {
      if (p === "peak" || p === "climbs") {
        front(p);
        return;
      }
      if (isOpen(p)) {
        e.stopImmediatePropagation();
        front(p);
      }
    },
    true,
  );
}

// Sync at once when a part opens or closes, not a moment later: the parts move focus into themselves
// straight after opening, which only works once they are shown.
const hiddenProp = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "hidden")!;
for (const p of ["list", "filters", "trip", "climbs"] as Pane[]) {
  Object.defineProperty(els[p], "hidden", {
    configurable: true,
    get() {
      return hiddenProp.get!.call(this);
    },
    set(v: boolean) {
      hiddenProp.set!.call(this, v);
      sync();
    },
  });
}
/** For the peak panel, which opens by class: call straight after it opens (front: a peak was picked,
 *  so it comes to the front even if it was open behind the list) or closes. */
export function syncSide(front?: "peak") {
  if (front && isOpen(front)) order = [front, ...order.filter((x) => x !== front)];
  sync();
}

let wasInCountry = inCountry();
function onBody() {
  const now = inCountry();
  if (now && !wasInCountry && saved === "filters" && !isPhone() && !isOpen("filters")) tabs.filters!.click();
  wasInCountry = now;
}
new MutationObserver(onBody).observe(document.body, { attributes: true, attributeFilter: ["class"] });
queueMicrotask(() => {
  wasInCountry = false;
  onBody();
});

// Keyboard shortcuts (not while typing): L list, F filters, P the open peak, D light/dark, / search.
document.addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
  const t = e.target as HTMLElement;
  if (t instanceof Element && t.closest("input, select, textarea, [contenteditable]")) return;
  const k = e.key.toLowerCase();
  const focusIn = (sel: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(sel)?.focus());
  if (k === "l" && inCountry()) {
    if (isOpen("list")) front("list");
    else tabs.list!.click();
    focusIn('#list-items button[tabindex="0"], #list-q');
  } else if (k === "f" && inCountry()) {
    if (isOpen("filters")) front("filters");
    else tabs.filters!.click();
    focusIn("#filters input, #filters select");
  } else if (k === "p" && isOpen("peak")) {
    front("peak");
    focusIn("#panel-title");
  } else if (k === "d") {
    document.getElementById("theme-toggle")?.click();
  } else if (e.key === "/") {
    focusIn("#search");
  } else return;
  e.preventDefault();
});

const mo = new MutationObserver(sync);
for (const el of Object.values(els)) mo.observe(el, { attributes: true, attributeFilter: ["hidden", "class"] });
mo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
mo.observe(document.getElementById("panel-body")!, { childList: true });
sync();

export function currentPane(): string {
  return side.dataset.tab ?? "";
}
