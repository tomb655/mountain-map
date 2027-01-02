// Quick filters: a row of buttons over the map for the filters people change most. Each opens a small
// menu that drives the same controls as the Filters tab, so there is one set of filter state.

const box = document.getElementById("quick") as HTMLElement;
const form = document.getElementById("filters") as HTMLFormElement;

interface Chip {
  key: string;
  /** Label when nothing is chosen. */
  name: string;
  /** Label for the current choice, or null when nothing is chosen. */
  label(): string | null;
  /** The menu's HTML. */
  menu(): string;
}

const sel = (id: string) => document.getElementById(id) as HTMLSelectElement;
const checks = (boxId: string) => [...document.querySelectorAll<HTMLInputElement>(`#${boxId} input[type=checkbox]`)];
const labelText = (cb: HTMLInputElement) => {
  const l = cb.closest("label")!.cloneNode(true) as HTMLElement;
  l.querySelectorAll(".n, .sr-only, input").forEach((x) => x.remove());
  return l.textContent!.trim();
};
const countOf = (cb: HTMLInputElement) => cb.closest("label")!.querySelector(".n")?.textContent ?? "";

function selectChip(key: string, id: string, name: string): Chip {
  return {
    key,
    name,
    label: () => (sel(id).value && sel(id).value !== "0" ? sel(id).selectedOptions[0]?.textContent ?? null : null),
    menu: () =>
      [...sel(id).options]
        .map(
          (o) =>
            `<button type="button" role="menuitemradio" aria-checked="${o.selected}" data-sel="${id}" data-val="${o.value}">${o.textContent}</button>`,
        )
        .join(""),
  };
}

function checkChip(key: string, boxId: string, name: string, some: (on: number, all: number) => string | null): Chip {
  return {
    key,
    name,
    label: () => {
      const cbs = checks(boxId).filter((c) => !c.closest("label")!.hidden);
      return some(cbs.filter((c) => c.checked).length, cbs.length);
    },
    menu: () =>
      checks(boxId)
        .filter((c) => !c.closest("label")!.hidden)
        .map((c) => {
          const sw = c.closest("label")!.querySelector(".swatch");
          return (
            `<button type="button" role="menuitemcheckbox" aria-checked="${c.checked}" data-cb="${c.dataset.diff ?? c.dataset.gear}" data-box="${boxId}">` +
            `${sw ? sw.outerHTML : ""}<span class="qn">${labelText(c)}</span><span class="qc">${countOf(c)}</span></button>`
          );
        })
        .join(""),
  };
}

const chips: Chip[] = [
  checkChip("grades", "f-difficulty", "Difficulty", (on, all) => (on === all ? null : on === 0 ? "No grades" : `${on} ${on === 1 ? "grade" : "grades"}`)),
  selectChip("hours", "f-hours", "Time"),
  selectChip("climb", "f-climb", "Climb"),
  selectChip("month", "f-month", "Month"),
  selectChip("wx", "f-wx", "Weather"),
  checkChip("gear", "f-gear", "Gear", (on, all) => (on === all ? null : `Without ${all - on} ${all - on === 1 ? "item" : "items"}`)),
];

let openKey: string | null = null;

function render() {
  box.innerHTML = chips
    .map((c) => {
      const l = c.label();
      return (
        `<div class="qchip-wrap"><button type="button" class="qchip${l ? " on" : ""}" data-key="${c.key}" aria-haspopup="true" aria-expanded="${openKey === c.key}" aria-controls="q-${c.key}">` +
        `${l ?? c.name}<span class="caret" aria-hidden="true"></span></button>` +
        (openKey === c.key ? `<div class="qmenu" id="q-${c.key}" role="menu" aria-label="${c.name}">${c.menu()}</div>` : "") +
        `</div>`
      );
    })
    .join("");
}

function open(key: string | null, focusMenu = false) {
  openKey = key;
  render();
  if (key && focusMenu) box.querySelector<HTMLElement>(".qmenu button")?.focus();
}

box.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  const chip = t.closest<HTMLButtonElement>(".qchip");
  if (chip) {
    const k = chip.dataset.key!;
    open(openKey === k ? null : k, (e as MouseEvent).detail === 0);
    return;
  }
  const item = t.closest<HTMLButtonElement>(".qmenu button");
  if (!item) return;
  if (item.dataset.sel) {
    const s = sel(item.dataset.sel);
    s.value = item.dataset.val!;
    s.dispatchEvent(new Event("change", { bubbles: true }));
    const key = openKey;
    open(null);
    box.querySelector<HTMLElement>(`.qchip[data-key="${key}"]`)?.focus();
  } else if (item.dataset.cb) {
    const attr = item.dataset.box === "f-difficulty" ? "data-diff" : "data-gear";
    const cb = form.querySelector<HTMLInputElement>(`[${attr}="${item.dataset.cb}"]`)!;
    cb.click(); // fires the form's change handler
    const at = item.dataset.cb;
    render();
    box.querySelector<HTMLElement>(`.qmenu [data-cb="${at}"]`)?.focus();
  }
});

box.addEventListener("keydown", (e) => {
  const items = [...box.querySelectorAll<HTMLElement>(".qmenu button")];
  const i = items.indexOf(document.activeElement as HTMLElement);
  if (e.key === "Escape" && openKey) {
    e.stopPropagation();
    const key = openKey;
    open(null);
    box.querySelector<HTMLElement>(`.qchip[data-key="${key}"]`)?.focus();
  } else if (i >= 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
    e.preventDefault();
    items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus();
  } else if (i >= 0 && (e.key === "Home" || e.key === "End")) {
    e.preventDefault();
    items[e.key === "Home" ? 0 : items.length - 1].focus();
  }
});
// Tabbing out of a menu closes it.
box.addEventListener("focusout", (e) => {
  const to = e.relatedTarget as Node | null;
  if (openKey && to && !box.contains(to)) open(null);
});

document.addEventListener("click", (e) => {
  // composedPath: the clicked chip may already have been replaced by the re-render.
  if (openKey && !e.composedPath().includes(box)) open(null);
});

// Keep the labels in step with the Filters tab, the URL and resets.
// (A frame later: the Filters tab updates its counts and hidden options after the change event.)
const later = () => requestAnimationFrame(() => {
  if (!box.contains(document.activeElement)) render();
});
form.addEventListener("change", later);
document.addEventListener("mm:change", later);
const mo = new MutationObserver(() => {
  box.hidden = !document.body.classList.contains("in-country");
});
mo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
box.hidden = !document.body.classList.contains("in-country");
render();

// Phones: the row sits inside the top bar, under the search box, and scrolls sideways; the menus open
// as a card along the bottom of the screen. Desktop: over the top of the map.
const phone = window.matchMedia("(max-width: 720px)");
const home = box.parentElement!;
const homeNext = box.nextSibling;
function place() {
  if (phone.matches) document.getElementById("legend")!.before(box);
  else home.insertBefore(box, homeNext);
}
phone.addEventListener("change", place);
place();
