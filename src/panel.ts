import type { Mountain } from "./types";
import { DIFFICULTY_LABEL, DIFFICULTY_NAME, GEAR_NAME } from "./icons";

const panel = document.getElementById("panel") as HTMLElement;
const body = document.getElementById("panel-body") as HTMLElement;
let onUserClose: () => void = () => closePanel();
/** What the close button does (main.ts also updates the URL). */
export function setOnUserClose(cb: () => void) {
  onUserClose = cb;
}
document.getElementById("panel-close")!.addEventListener("click", () => onUserClose());

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const NOT_DRAFTED = `<span class="missing">Not drafted yet</span>`;
const UNKNOWN = `<span class="missing">Unknown</span>`;

function list(items: string[] | undefined) {
  if (!items || !items.length) return `<p>${NOT_DRAFTED}</p>`;
  return `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
}

function para(text: string | undefined) {
  return text ? `<p>${esc(text)}</p>` : `<p>${NOT_DRAFTED}</p>`;
}

function fact(label: string, value: string | number | null | undefined, suffix = "") {
  const v = value === null || value === undefined || value === "" ? UNKNOWN : `${esc(value)}${suffix}`;
  return `<div class="fact"><dt>${label}</dt><dd>${v}</dd></div>`;
}

export function openPanel(m: Mountain, attribution = "") {
  const r = m.normalRoute ?? ({} as Mountain["normalRoute"]);
  const diff = m.difficulty;
  const diffBadge = diff
    ? `<span class="badge ${diff}" title="${esc(DIFFICULTY_LABEL[diff])}">${DIFFICULTY_NAME[diff]}</span>`
    : `<span class="badge none">not rated</span>`;
  const source =
    m.contentSource === "verified"
      ? `<span class="source verified">Verified</span>`
      : m.contentSource === "ai-drafted"
        ? `<span class="source drafted">AI-drafted</span>`
        : m.contentSource === "generated"
          ? `<span class="source generated">Estimated from map data</span>`
          : `<span class="source none">No description yet</span>`;
  const est = new Set<string>(m.estimated ?? []);
  const approx = (key: string, text: string | null) => (text != null && est.has(key) ? `≈ ${text}` : text);
  const disclaimer =
    m.contentSource === "generated"
      ? "No one has written up this mountain yet. Its route, time and difficulty are worked out automatically from OpenStreetMap paths and elevation data, and may be badly wrong. Check a current guidebook, map and mountain forecast before you go."
      : "Route and gear info is AI-drafted and may be wrong. Check a current guidebook, map and mountain forecast before you go.";

  body.innerHTML = `
    <header class="panel-head">
      <h2 id="panel-title">${esc(m.name)}</h2>
      <p class="sub">${esc(m.region)}</p>
      <div class="badges">${diffBadge}${source}</div>
    </header>

    <div class="disclaimer" role="note">
      ${disclaimer}
    </div>

    <dl class="facts">
      ${fact("Height", `${m.heightM} m / ${m.heightFt.toLocaleString()} ft`)}
      ${fact("Prominence", m.prominenceM, m.prominenceM != null ? " m" : "")}
      ${fact("Summit", `${m.lat.toFixed(5)}, ${m.lon.toFixed(5)}`)}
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
      <dl class="facts route">
        ${fact("Start", r.start)}
        ${fact("Parking", r.parking)}
        ${fact("Distance", approx("distanceKm", r.distanceKm != null ? `${r.distanceKm} km` : null))}
        ${fact("Ascent", approx("ascentM", r.ascentM != null ? `${r.ascentM.toLocaleString("en-GB")} m` : null))}
        ${fact("Typical time", approx("typicalHours", formatHours(r.typicalHours)))}
      </dl>
      ${est.size && m.contentSource !== "generated" ? `<p class="estimate-note">≈ Estimated: ${esc(m.estimateBasis)}, from OpenStreetMap paths and Copernicus elevation data. The written route below may differ.</p>` : ""}
      ${est.size && m.contentSource === "generated" ? `<p class="estimate-note">≈ Estimated: ${esc(m.estimateBasis)}, from OpenStreetMap paths and Copernicus elevation data.</p>` : ""}
      ${para(r.description)}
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

    <section>
      <h3>Links</h3>
      ${
        m.links?.length
          ? `<ul class="links">${m.links.map((l) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a></li>`).join("")}</ul>`
          : `<p>${NOT_DRAFTED}</p>`
      }
    </section>

    <footer class="panel-foot">
      ${attribution ? `Height, prominence and position: ${esc(attribution)}.` : ""}
      ${m.lastUpdated ? `Content last updated ${esc(m.lastUpdated)}.` : ""}
    </footer>
  `;
  panel.classList.add("open");
  panel.setAttribute("aria-hidden", "false");
  body.scrollTop = 0;
}

export function closePanel() {
  panel.classList.remove("open");
  panel.setAttribute("aria-hidden", "true");
}

// "6-8" -> "6-8 hours"; "6-8 (with Ben More)" -> "6-8 hours (with Ben More)". Values that already
// say "day" or "hour" (e.g. "2 days (hut night)") are shown as written.
function formatHours(v: string | number | null | undefined): string | null {
  if (v == null || v === "") return null;
  const s = String(v);
  if (/day|hour/i.test(s)) return s;
  return s.replace(/^(\d[\d.,–-]*)/, "$1 hours");
}
