// Settings: dark mode, units, language, and the safety note (kept here rather than on every peak).
import { getUnits, setUnits } from "./units";

const btn = document.getElementById("settings-btn") as HTMLButtonElement;
const box = document.getElementById("settings") as HTMLElement;
const dark = document.getElementById("set-dark") as HTMLInputElement;

function sync() {
  dark.checked = document.documentElement.dataset.theme === "dark";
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
