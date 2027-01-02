import { startByText } from "./daylight";
import type { Mountain, Link } from "./types";
import { DIFFICULTY_LABEL, DIFFICULTY_NAME, GEAR_NAME } from "./icons";
import { esc, thumbUrl, isChecked } from "./util";
import { getUnits, setUnits, heightBoth, distance, climb } from "./units";
import { makeSheet } from "./sheet";
import { profileHtml } from "./profile";
import { routeMapHtml, fillRouteMap } from "./routemap";
import { syncSide } from "./side";

const panel = document.getElementById("panel") as HTMLElement;
const body = document.getElementById("panel-body") as HTMLElement;
const nav = document.getElementById("panel-nav") as HTMLElement;

export interface PanelContext {
  attribution?: string;
  /** Position in the list order, for previous/next. */
  position?: { index: number; total: number };
  /** Shareable link to this peak. */
  shareUrl: string;
  /** Where "Report a problem" goes. */
  reportUrl?: string;
  /** Extra HTML for the header (e.g. the climbed toggle). */
  headerExtra?: string;
  /** Extra HTML section after the hazards (e.g. nearby peaks). */
  extraSection?: string;
}

let handlers: { onClose: () => void; onStep: (delta: number) => void } = {
  onClose: () => closePanel(),
  onStep: () => undefined,
};
/** What the close and previous/next buttons do (main.ts also updates the URL). */
export function setPanelHandlers(h: typeof handlers) {
  handlers = h;
}
document.getElementById("panel-close")!.addEventListener("click", () => handlers.onClose());
const sheet = makeSheet(panel, document.getElementById("panel-grip") as HTMLButtonElement, () => handlers.onClose());
nav.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-step]");
  if (b && !b.disabled) handlers.onStep(Number(b.dataset.step));
});

// The "More" menu: links and tools that don't need to be one tap away.
function setMore(open: boolean, focus = false) {
  const btn = body.querySelector<HTMLButtonElement>(".more-btn");
  const menu = body.querySelector<HTMLElement>(".more-menu");
  if (!btn || !menu) return;
  btn.setAttribute("aria-expanded", String(open));
  menu.hidden = !open;
  if (open && focus) menu.querySelector<HTMLElement>("a, button")?.focus();
}
document.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  if (t.closest(".more-btn")) {
    const open = t.closest(".more-btn")!.getAttribute("aria-expanded") !== "true";
    setMore(open, open && (e as MouseEvent).detail === 0); // keyboard: focus the first item
  } else if (!t.closest(".more-menu")) setMore(false);
});
// Tabbing out of the More menu closes it.
body.addEventListener("focusout", (e) => {
  const to = e.relatedTarget as Node | null;
  const more = body.querySelector(".more");
  if (more && to && !more.contains(to) && body.querySelector(".more-menu:not([hidden])")) setMore(false);
});
body.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  const menu = body.querySelector<HTMLElement>(".more-menu");
  if (!menu || menu.hidden) return;
  e.stopPropagation();
  setMore(false);
  body.querySelector<HTMLElement>(".more-btn")?.focus();
});

// Quick actions: copy buttons and the units toggle.
body.addEventListener("click", async (e) => {
  const t = e.target as HTMLElement;
  if (t.closest("button[data-print]")) {
    void fillRouteMap(body).then(() => window.print()); // the printed route map's tiles first
    return;
  }
  const copy = t.closest<HTMLButtonElement>("button[data-copy]");
  if (copy) {
    const text = copy.dataset.copy!;
    const label = copy.textContent;
    const share = copy.dataset.share === "1" && typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;
    try {
      if (share) {
        await navigator.share({ title: document.title, url: text });
        return;
      }
      await navigator.clipboard.writeText(text);
      copy.textContent = "Copied";
    } catch {
      copy.textContent = "Couldn't copy";
    }
    setTimeout(() => (copy.textContent = label), 1500);
    return;
  }
  const u = t.closest<HTMLButtonElement>("button[data-units]");
  if (u) setUnits(u.dataset.units as "metric" | "imperial");
});

/** The first link of a kind, or (in older data without kinds) whose label matches. */
function findLink(m: Mountain, kind: Link["kind"], re: RegExp) {
  return m.links?.find((l) => l.kind === kind) ?? m.links?.find((l) => !l.kind && re.test(l.label));
}

const LINK_GROUPS: [NonNullable<Link["kind"]>, string][] = [
  ["guidebook", "Guidebooks and route reports"],
  ["forecast", "Weather"],
  ["hut", "Huts"],
  ["webcam", "Webcams"],
  ["wiki", "Encyclopedia"],
  ["other", "Other"],
];

function linkItem(l: Link) {
  return `<li><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a></li>`;
}

/** Links grouped by kind when the data has kinds, else one plain list. */
function linksHtml(links: Link[]) {
  if (!links.some((l) => l.kind)) return `<ul class="links">${links.map(linkItem).join("")}</ul>`;
  return LINK_GROUPS.map(([k, title]) => {
    const of = links.filter((l) => (l.kind ?? "other") === k);
    return of.length ? `<h4 class="link-group">${title}</h4><ul class="links">${of.map(linkItem).join("")}</ul>` : "";
  }).join("");
}

function photoHtml(m: Mountain) {
  const p = m.photo;
  if (!p?.url || !/^https:\/\//.test(p.url)) return "";
  const credit = [p.author ? `Photo: ${esc(p.author.replace(/\.\s*$/, ""))}` : "Photo", p.license ? esc(p.license) : ""].filter(Boolean).join(", ");
  return (
    `<figure class="peak-photo">` +
    `<img src="${esc(thumbUrl(p))}"${thumbUrl(p) !== thumbUrl(p, 960) ? ` srcset="${esc(thumbUrl(p))} 500w, ${esc(thumbUrl(p, 960))} 960w" sizes="(max-width: 720px) 100vw, 380px"` : ""} data-full="${esc(p.url)}" alt="" loading="lazy" decoding="async" width="500" height="312" />` +
    `<figcaption>${p.page ? `<a href="${esc(p.page)}" target="_blank" rel="noopener noreferrer">${credit}</a>` : credit}, via Wikimedia Commons</figcaption>` +
    `</figure>`
  );
}


function noRouteHtml(r: Mountain["normalRoute"]) {
  return `<p class="no-route" lang="en">${esc(r.description || "No mapped path reaches this summit, so there's no route to show yet. Check a local guidebook or hut warden.")}</p>`;
}

const NOT_DRAFTED = `<span class="missing">Not drafted yet</span>`;
const UNKNOWN = `<span class="missing">Unknown</span>`;

function list(items: string[] | undefined) {
  if (!items || !items.length) return `<p>${NOT_DRAFTED}</p>`;
  return `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
}

function para(text: string | undefined) {
  return text ? `<p lang="en">${esc(text)}</p>` : `<p>${NOT_DRAFTED}</p>`;
}

function fact(label: string, value: string | number | null | undefined, suffix = "") {
  const v = value === null || value === undefined || value === "" ? UNKNOWN : `${esc(value)}${suffix}`;
  return `<div class="fact"><dt>${label}</dt><dd>${v}</dd></div>`;
}

let lastFocus: HTMLElement | null = null;

export function openPanel(m: Mountain, ctx: PanelContext, opts: { focus?: boolean; keepScroll?: boolean } = {}) {
  const attribution = ctx.attribution ?? "";
  const r = m.normalRoute ?? ({} as Mountain["normalRoute"]);
  const diff = m.difficulty;
  const diffBadge = diff
    ? `<span class="badge ${diff}" title="${esc(DIFFICULTY_LABEL[diff])}">${DIFFICULTY_NAME[diff]}</span>`
    : `<span class="badge none">not rated</span>`;
  const source =
    isChecked(m)
      ? `<span class="source verified" title="${esc(m.checkedOn ? `Route checked by the site owner on ${new Date(m.checkedOn).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : "Route checked by the site owner")}">✓ Checked</span>`
      : m.contentSource === "ai-drafted"
        ? ""
        : m.contentSource === "generated"
          ? `<span class="source generated">Estimated from map data</span>`
          : `<span class="source none">No description yet</span>`;
  const est = new Set<string>(m.estimated ?? []);
  // Nothing at all to say about the route (remote peaks with no mapped path): one clear line, not a column of "Unknown".
  const noRoute = !r.start && !r.parking && r.distanceKm == null && r.ascentM == null && !r.typicalHours && !m.route?.line?.length;
  const startBy = startByText(m);
  const approx = (key: string, text: string | null) => (text != null && est.has(key) ? `≈ ${text}` : text);
  const routeFacts = `
            <dl class="facts route">
        ${fact("Start", r.start)}
        ${fact("Parking", r.parking)}
        ${fact("Distance", approx("distanceKm", r.distanceKm != null ? distance(r.distanceKm) : null))}
        ${fact("Ascent", approx("ascentM", r.ascentM != null ? climb(r.ascentM) : null))}
        ${fact("Typical time", approx("typicalHours", formatHours(r.typicalHours)))}
        ${startBy ? fact("Start by today", startBy) : ""}
      </dl>
      ${est.size && m.contentSource !== "generated" ? `<p class="estimate-note">≈ Estimated: ${esc(m.estimateBasis)}, from OpenStreetMap paths and Copernicus elevation data. The written route below may differ.</p>` : ""}
      ${est.size && m.contentSource === "generated" ? `<p class="estimate-note">≈ Estimated: ${esc(m.estimateBasis)}, from OpenStreetMap paths and Copernicus elevation data.</p>` : ""}
      ${routeMapHtml(m.route?.line)}
      ${profileHtml(m.route?.line)}
      ${para(r.description)}`;
  const wiki = findLink(m, "wiki", /wikipedia/i);
  const forecast = findLink(m, "forecast", /forecast|weather/i);
  const coords = `${m.lat.toFixed(5)}, ${m.lon.toFixed(5)}`;
  const osm = `https://www.openstreetmap.org/?mlat=${m.lat}&mlon=${m.lon}#map=15/${m.lat}/${m.lon}`;
  const gmaps = `https://www.google.com/maps/search/?api=1&query=${m.lat},${m.lon}`;
  const a = (href: string, label: string, cls = "") =>
    `<a class="act${cls}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  const units = getUnits();

  const pos = ctx.position;
  nav.innerHTML = pos
    ? `<button type="button" data-step="-1" ${pos.index <= 0 ? "disabled" : ""} aria-label="Previous peak" title="Previous peak (←)">‹</button>` +
      `<span>${(pos.index + 1).toLocaleString("en-GB")} of ${pos.total.toLocaleString("en-GB")}</span>` +
      `<button type="button" data-step="1" ${pos.index >= pos.total - 1 ? "disabled" : ""} aria-label="Next peak" title="Next peak (→)">›</button>`
    : "";

  body.innerHTML = `
    <header class="panel-head">
      <h2 id="panel-title" tabindex="-1">${esc(m.name)}</h2>
      <p class="sub">${esc(m.region)}</p>
      <div class="badges">${diffBadge}${source}</div>
    </header>

    <div class="actions" role="group" aria-label="Links and tools">
      ${forecast ? a(forecast.url, "Mountain forecast", " primary") : ""}
      ${ctx.headerExtra ?? ""}
      <div class="more">
        <button type="button" class="act more-btn" aria-expanded="false" aria-controls="more-menu" title="More links and tools"><span aria-hidden="true">⋯ </span>More</button>
        <div class="more-menu" id="more-menu" hidden>
          ${wiki ? a(wiki.url, /search/i.test(wiki.label) ? "Search Wikipedia" : "Wikipedia") : ""}
          ${a(osm, "OpenStreetMap")}
          ${a(gmaps, "Google Maps")}
          <button type="button" class="act" data-copy="${esc(coords)}" title="Copy ${esc(coords)}">Copy coordinates</button>
          <button type="button" class="act" data-copy="${esc(ctx.shareUrl)}" data-share="1">Copy link</button>
          <button type="button" class="act" data-print="1">Print route card</button>
          <button type="button" class="act" data-gpx="1" title="For GPS watches and map apps">Download GPX</button>
        </div>
      </div>
    </div>
    ${photoHtml(m)}
    <p class="print-only print-link"><span class="print-qr" data-qr="${esc(ctx.shareUrl)}" role="img" aria-label="QR code for this page"></span>Online: ${esc(ctx.shareUrl)}<br>Printed ${esc(new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }))} from Mountain Map. Check conditions and a mountain forecast before you go.</p>

    <div class="units" role="group" aria-label="Units">
      <button type="button" data-units="metric" aria-pressed="${units === "metric"}">m / km</button>
      <button type="button" data-units="imperial" aria-pressed="${units === "imperial"}">ft / mi</button>
    </div>
    <dl class="facts">
      ${fact("Height", heightBoth(m.heightM, m.heightFt))}
      ${fact("Prominence", m.prominenceM != null ? climb(m.prominenceM) : null)}
      ${fact("Summit", coords)}
      ${fact("Nearest town", m.nearestTown)}
    </dl>

    <section>
      <h3>Difficulty (summer)</h3>
      ${diff ? `<p><strong>${esc(DIFFICULTY_LABEL[diff])}.</strong> ${esc(m.difficultyReason)}</p>` : `<p>${NOT_DRAFTED}</p>`}
    </section>

    <section>
      <h3>Summary</h3>
      ${para(m.summary)}
    </section>

    <section>
      <h3>Normal route</h3>
      ${noRoute ? noRouteHtml(r) : routeFacts}
    </section>

    <section>
      <h3>Gear</h3>
      ${
        m.contentSource === "none"
          ? ""
          : m.gearNeeded?.length
            ? `<p class="gear-label">Specialist gear needed in summer:</p><ul class="gear-needed">${m.gearNeeded.map((g) => `<li>${esc(GEAR_NAME[g])}</li>`).join("")}</ul>`
            : `<p class="gear-label">No specialist gear needed in summer: walking gear only.</p>`
      }
      <div class="gear">
        <div><h4>Summer</h4>${list(m.gear?.summer)}</div>
        <div><h4>Winter</h4>${list(m.gear?.winter)}</div>
      </div>
    </section>

    <section>
      <h3>When to go</h3>
      ${m.bestMonths?.length ? `<p class="months">${m.bestMonths.map((x) => `<span>${esc(x)}</span>`).join("")}</p>` : `<p>${NOT_DRAFTED}</p>`}
      ${m.seasonNotes ? `<p>${esc(m.seasonNotes)}</p>` : ""}
    </section>

    <section>
      <h3>Hazards</h3>
      ${list(m.hazards)}
    </section>

    ${ctx.extraSection ?? ""}

    <section class="links-section">
      <h3>Links</h3>
      ${
        m.links?.length
          ? linksHtml(m.links)
          : `<p>${NOT_DRAFTED}</p>`
      }
    </section>

    <footer class="panel-foot">
      <p class="foot-links">${ctx.reportUrl ? `<a href="${esc(ctx.reportUrl)}" target="_blank" rel="noopener">Report a problem<span class="sr-only"> with ${esc(m.name)} (opens GitHub)</span></a> · ` : ""}<a href="${import.meta.env.BASE_URL}about.html">About this data</a></p>
      ${attribution ? `Height, prominence and position: ${esc(attribution)}.` : ""}
      ${m.lastUpdated ? `Content last updated ${esc(m.lastUpdated)}.` : ""}
    </footer>
  `;
  foldSections(body);
  const wasOpen = panel.classList.contains("open");
  if (!wasOpen) sheet.reset();
  panel.classList.add("open");
  document.body.classList.add("panel-open");
  panel.setAttribute("aria-hidden", "false");
  panel.inert = false;
  syncSide("peak");
  if (!opts.keepScroll) body.scrollTop = 0;
  if (opts.focus) {
    if (!wasOpen && !panel.contains(document.activeElement)) lastFocus = document.activeElement as HTMLElement | null;
    (body.querySelector("#panel-title") as HTMLElement).focus({ preventScroll: true });
  }
}

export function closePanel() {
  const hadFocus = panel.contains(document.activeElement);
  panel.classList.remove("open");
  document.body.classList.remove("panel-open");
  panel.setAttribute("aria-hidden", "true");
  panel.inert = true;
  syncSide();
  // Give focus back to where it was (e.g. the list row) rather than losing it with the panel.
  if (hadFocus) {
    // A list row may have been re-rendered since; find its replacement by peak id.
    const id = lastFocus?.dataset.id;
    const target = lastFocus?.isConnected
      ? lastFocus
      : id
        ? document.querySelector<HTMLElement>(`#list-items button[data-id="${CSS.escape(id)}"]`)
        : null;
    if (target) target.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur();
  }
  lastFocus = null;
}

// "6-8" -> "6-8 hours"; "6-8 (with Ben More)" -> "6-8 hours (with Ben More)". Values that already
// say "day" or "hour" (e.g. "2 days (hut night)") are shown as written.
function formatHours(v: string | number | null | undefined): string | null {
  if (v == null || v === "") return null;
  const s = String(v);
  if (/day|hour/i.test(s)) return s;
  return s.replace(/^(\d[\d.,–-]*)/, "$1 hours");
}

// ---------- Folding sections ----------
// Each section's heading becomes a button that folds it. On phones the longer reference sections
// start folded; on wider screens everything starts open. A row of links under the facts jumps to a
// section (unfolding it). What you fold or unfold is kept for the next peak during this visit.
const FOLD_ON_PHONE = new Set(["gear", "when-to-go", "hazards", "summit-forecast", "nearby-peaks", "links"]);
const NAV_LABEL: Record<string, string> = {
  "normal-route": "Route",
  gear: "Gear",
  "when-to-go": "Season",
  hazards: "Hazards",
  "summit-forecast": "Forecast",
  "nearby-peaks": "Nearby",
  links: "Links",
};
const foldChoice = new Map<string, boolean>();
const slug = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, "").trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function setFold(sec: HTMLElement, shut: boolean) {
  const btn = sec.querySelector<HTMLButtonElement>(":scope > h3 > .fold-btn");
  const content = sec.querySelector<HTMLElement>(":scope > .fold-body");
  if (!btn || !content) return;
  btn.setAttribute("aria-expanded", String(!shut));
  content.hidden = shut;
  sec.classList.toggle("shut", shut);
}

function foldSections(root: HTMLElement) {
  const phone = matchMedia("(max-width: 720px)").matches;
  const nav: string[] = [];
  for (const sec of root.querySelectorAll<HTMLElement>(":scope > section")) {
    const h = sec.querySelector<HTMLElement>(":scope > h3");
    if (!h) continue;
    const key = slug(h.textContent ?? "");
    if (!key) continue;
    sec.id = `sec-${key}`;
    sec.classList.add("fold");
    const content = document.createElement("div");
    content.className = "fold-body";
    content.id = `sec-${key}-body`;
    while (h.nextSibling) content.appendChild(h.nextSibling);
    sec.appendChild(content);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "fold-btn";
    btn.setAttribute("aria-controls", content.id);
    btn.dataset.fold = key;
    btn.append(...h.childNodes);
    h.appendChild(btn);
    setFold(sec, foldChoice.get(key) ?? (phone && FOLD_ON_PHONE.has(key)));
    if (NAV_LABEL[key]) nav.push(`<a href="#sec-${key}" data-jump="${key}">${NAV_LABEL[key]}</a>`);
  }
  if (nav.length > 2) {
    const bar = document.createElement("nav");
    bar.className = "sec-nav";
    bar.setAttribute("aria-label", "Sections");
    bar.innerHTML = nav.join("");
    (root.querySelector(":scope > .facts") ?? root.querySelector(":scope > .panel-head"))?.after(bar);
  }
}

body.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  const btn = t.closest<HTMLButtonElement>(".fold-btn");
  if (btn) {
    const sec = btn.closest<HTMLElement>("section.fold")!;
    const shut = btn.getAttribute("aria-expanded") === "true";
    setFold(sec, shut);
    foldChoice.set(btn.dataset.fold!, shut);
    return;
  }
  const jump = t.closest<HTMLAnchorElement>(".sec-nav a[data-jump]");
  if (jump) {
    e.preventDefault();
    const sec = body.querySelector<HTMLElement>(`#sec-${CSS.escape(jump.dataset.jump!)}`);
    if (!sec) return;
    setFold(sec, false);
    sec.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    sec.querySelector<HTMLButtonElement>(".fold-btn")?.focus({ preventScroll: true });
  }
});
