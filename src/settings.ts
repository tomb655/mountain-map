// Settings: dark mode, units, language, and the safety note (kept here rather than on every peak).
import { getUnits, setUnits } from "./units";
import { getClimbedFilter } from "./climbed";

const btn = document.getElementById("settings-btn") as HTMLButtonElement;
const box = document.getElementById("settings") as HTMLElement;
const dark = document.getElementById("set-dark") as HTMLInputElement;

const dim = document.getElementById("set-dim") as HTMLInputElement;
const bigText = document.getElementById("set-text") as HTMLInputElement;
const hideClimbed = document.getElementById("set-hide-climbed") as HTMLInputElement;
const home = document.getElementById("set-home") as HTMLSelectElement;
const HOME_KEY = "mountain-map-home-v1";

function sync() {
  hideClimbed.checked = getClimbedFilter() === "todo";
  dark.checked = document.documentElement.dataset.theme === "dark";
  dim.checked = document.documentElement.dataset.dim !== "off";
  dim.disabled = !dark.checked;
  bigText.checked = document.documentElement.dataset.text === "large";
  const u = getUnits();
  for (const b of box.querySelectorAll<HTMLButtonElement>("[data-set-units]")) b.setAttribute("aria-pressed", String(b.dataset.setUnits === u));
}

function setOpen(open: boolean, returnFocus = false) {
  box.hidden = !open;
  btn.setAttribute("aria-expanded", String(open));
  if (open) {
    sync();
    dark.focus();
  } else if (returnFocus) btn.focus();
}

btn.addEventListener("click", () => setOpen(box.hidden === true));
box.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  e.stopPropagation();
  setOpen(false, true);
});
document.addEventListener("click", (e) => {
  const path = e.composedPath();
  // (The dark mode switch works by clicking the moon button on the map, which mustn't close the card.)
  if (!box.hidden && e.isTrusted && !path.includes(box) && !path.includes(btn)) setOpen(false);
});
box.addEventListener("focusout", (e) => {
  const to = e.relatedTarget as Node | null;
  if (to && !box.contains(to) && to !== btn) setOpen(false);
});

// Dark mode: the same switch as the moon button on the map.
dark.addEventListener("change", () => {
  const want = dark.checked ? "dark" : "light";
  if (document.documentElement.dataset.theme !== want) document.getElementById("theme-toggle")?.click();
  sync();
});
box.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-set-units]");
  if (!b) return;
  setUnits(b.dataset.setUnits as Parameters<typeof setUnits>[0]);
  sync();
});
window.addEventListener("unitschange", sync);
sync();

// Hide climbed peaks: the same as "Not climbed yet" under Filters, so it sets that.
hideClimbed.addEventListener("change", () => {
  document.querySelector<HTMLInputElement>(`#filters input[name="climbed"][value="${hideClimbed.checked ? "todo" : "all"}"]`)?.click();
  sync();
});

// The country to open when the site starts with no link to a place.
export function getHome(): string {
  try {
    return localStorage.getItem(HOME_KEY) ?? "";
  } catch {
    return "";
  }
}
export function fillHome(countries: { iso: string; name: string }[]) {
  for (const c of [...countries].sort((a, b) => a.name.localeCompare(b.name))) home.add(new Option(c.name, c.iso));
  home.value = getHome();
  if (home.value !== getHome()) home.value = "";
}
home.addEventListener("change", () => {
  try {
    if (home.value) localStorage.setItem(HOME_KEY, home.value);
    else localStorage.removeItem(HOME_KEY);
  } catch {
    /* private mode */
  }
});

// Reset: forget everything this site keeps in the browser, then start again.
document.getElementById("set-reset")!.addEventListener("click", () => {
  if (!confirm("Reset everything? Your climbed list, trip, filters and settings in this browser will be deleted. This can't be undone.")) return;
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("mountain-map-")) localStorage.removeItem(k);
  } catch {
    /* nothing stored */
  }
  location.href = location.pathname;
});

// A short tip on the first visit, until it's dismissed.
const TIP_KEY = "mountain-map-tip-v1";
const tip = document.getElementById("tip") as HTMLElement;
try {
  tip.hidden = localStorage.getItem(TIP_KEY) === "seen" || navigator.webdriver;
} catch {
  tip.hidden = true;
}
document.getElementById("tip-close")!.addEventListener("click", () => {
  tip.hidden = true;
  try {
    localStorage.setItem(TIP_KEY, "seen");
  } catch {
    /* private mode */
  }
  document.getElementById("countries-q")?.focus();
});

// Dim the map in dark mode (on by default), and larger text: kept for later visits, and set before the
// page draws by the inline script in index.html.
const keep = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* private mode: for this visit only */
  }
};
dim.addEventListener("change", () => {
  if (dim.checked) delete document.documentElement.dataset.dim;
  else document.documentElement.dataset.dim = "off";
  keep("mountain-map-dim-v1", dim.checked ? null : "off");
});
bigText.addEventListener("change", () => {
  if (bigText.checked) document.documentElement.dataset.text = "large";
  else delete document.documentElement.dataset.text;
  keep("mountain-map-text-v1", bigText.checked ? "large" : null);
});
