// Review mode (open the site with ?review): step through a country's peaks one at a time, mark each
// "Looks right" or "Needs fixing" with a note, and export the notes for the data build. Progress is
// kept in this browser only. It's a tool for whoever checks the content, so it stays in English.
import type { Mountain } from "./types";
import { esc } from "./util";

const KEY = "mountain-map-review-v1";
export type Verdict = { ok: boolean; note: string; at: string; name: string };
export type Scope = "written" | "all";

export interface ReviewApi {
  iso(): string | null;
  peak(): Mountain | null;
  peaks(): Mountain[];
  open(m: Mountain): void;
}

export function loadVerdicts(): Record<string, Verdict> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
const save = (v: Record<string, Verdict>) => localStorage.setItem(KEY, JSON.stringify(v));

/** The peaks to check, highest first: written routes only, or every peak. */
export function queue(peaks: Mountain[], scope: Scope): Mountain[] {
  return peaks.filter((m) => scope === "all" || m.contentSource === "ai-drafted" || m.contentSource === "verified").sort((a, b) => b.heightM - a.heightM);
}

/** The export: every verdict, plus the peaks that need fixing first, for the data build to act on. */
export function exportNotes(v: Record<string, Verdict>) {
  const rows = Object.entries(v).map(([id, r]) => ({ id, iso: id.split("-")[0], name: r.name, verdict: r.ok ? "looks-right" : "needs-fixing", note: r.note, checkedAt: r.at }));
  rows.sort((a, b) => (a.verdict === b.verdict ? a.id.localeCompare(b.id) : a.verdict === "needs-fixing" ? -1 : 1));
  return { exported: new Date().toISOString(), checked: rows.length, needsFixing: rows.filter((r) => r.verdict === "needs-fixing").length, peaks: rows };
}

export function initReview(api: ReviewApi) {
  let verdicts = loadVerdicts();
  let scope: Scope = (sessionStorage.getItem(KEY + "-scope") as Scope) || "written";
  const bar = document.createElement("section");
  bar.id = "review";
  bar.lang = "en";
  bar.setAttribute("aria-label", "Checking peaks");
  document.body.append(bar);
  document.body.classList.add("reviewing");

  const list = () => queue(api.peaks(), scope);
  const nextUnchecked = (from: number, dir: 1 | -1) => {
    const q = list();
    for (let i = from + dir; i >= 0 && i < q.length; i += dir) if (!verdicts[q[i].id] && !q[i].checkedOn) return q[i];
    return null;
  };

  function render() {
    const iso = api.iso();
    const q = list();
    const m = api.peak();
    // Peaks already recorded as checked in the data count as done.
    const done = q.filter((p) => verdicts[p.id] || p.checkedOn).length;
    const fixes = q.filter((p) => verdicts[p.id] && !verdicts[p.id].ok).length;
    const idx = m ? q.findIndex((p) => p.id === m.id) : -1;
    const v = m ? verdicts[m.id] : undefined;
    const scopeSel = `<label>Check <select id="rv-scope"><option value="written"${scope === "written" ? " selected" : ""}>written routes</option><option value="all"${scope === "all" ? " selected" : ""}>every peak</option></select></label>`;
    if (!iso) {
      bar.innerHTML = `<p><strong>Checking peaks.</strong> Pick a country to start. ${scopeSel}</p><div class="rv-row"><button type="button" data-rv="export">Download notes</button><button type="button" data-rv="exit">Stop checking</button></div>`;
      return;
    }
    const head = `<p class="rv-progress" aria-live="polite"><strong>${done.toLocaleString()} of ${q.length.toLocaleString()} checked</strong>${fixes ? `, ${fixes} need fixing` : ""}. ${scopeSel}</p>`;
    const peakRow = m
      ? idx < 0
        ? `<p>${esc(m.name)} isn't in this list.</p>`
        : `<p class="rv-peak">${idx + 1}. <strong>${esc(m.name)}</strong>${v ? ` <span class="rv-tag ${v.ok ? "ok" : "fix"}">${v.ok ? "Looks right" : "Needs fixing"}</span>` : ""}</p>` +
          `<label class="rv-note">Note <textarea id="rv-note" rows="2" placeholder="What's wrong, and the right answer if you know it">${esc(v?.note ?? "")}</textarea></label>` +
          `<div class="rv-row"><button type="button" class="rv-ok" data-rv="ok">✓ Looks right</button><button type="button" class="rv-fix" data-rv="fix">✗ Needs fixing</button>` +
          (v ? `<button type="button" data-rv="undo">Clear</button>` : "") +
          `</div>`
      : `<p>Open a peak, or start at the first one not checked yet.</p>`;
    bar.innerHTML =
      head +
      peakRow +
      `<div class="rv-row"><button type="button" data-rv="prev"${idx <= 0 ? " disabled" : ""}>‹ Previous</button><button type="button" data-rv="next">${m ? "Next not checked ›" : "Start ›"}</button>` +
      `<button type="button" data-rv="export"${Object.keys(verdicts).length ? "" : " disabled"}>Download notes</button><button type="button" data-rv="exit">Stop checking</button></div>`;
  }

  function mark(ok: boolean) {
    const m = api.peak();
    if (!m) return;
    const note = (bar.querySelector<HTMLTextAreaElement>("#rv-note")?.value ?? "").trim();
    verdicts[m.id] = { ok, note, at: new Date().toISOString(), name: m.name };
    save(verdicts);
    const q = list();
    const next = nextUnchecked(q.findIndex((p) => p.id === m.id), 1);
    if (next) api.open(next);
    else render();
  }

  bar.addEventListener("click", (e) => {
    const act = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-rv]")?.dataset.rv;
    if (!act) return;
    const q = list();
    const m = api.peak();
    const idx = m ? q.findIndex((p) => p.id === m.id) : -1;
    if (act === "ok") mark(true);
    else if (act === "fix") mark(false);
    else if (act === "undo" && m) {
      delete verdicts[m.id];
      save(verdicts);
      render();
    } else if (act === "prev" && idx > 0) api.open(q[idx - 1]);
    else if (act === "next") {
      const n = nextUnchecked(idx, 1) ?? nextUnchecked(-1, 1);
      if (n) api.open(n);
      else bar.querySelector(".rv-progress")!.textContent = "Every peak in this list is checked.";
    } else if (act === "export") {
      const blob = new Blob([JSON.stringify(exportNotes(verdicts), null, 2)], { type: "application/json" });
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `mountain-map-checks-${new Date().toISOString().slice(0, 10)}.json` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } else if (act === "exit") {
      const u = new URL(location.href);
      u.searchParams.delete("review");
      history.replaceState(history.state, "", u);
      bar.remove();
      document.body.classList.remove("reviewing");
    }
  });
  bar.addEventListener("change", (e) => {
    const t = e.target as HTMLElement;
    if (t.id === "rv-scope") {
      scope = (t as HTMLSelectElement).value as Scope;
      sessionStorage.setItem(KEY + "-scope", scope);
      render();
    } else if (t.id === "rv-note") {
      // Keep an edited note on a peak already marked.
      const m = api.peak();
      if (m && verdicts[m.id]) {
        verdicts[m.id].note = (t as HTMLTextAreaElement).value.trim();
        save(verdicts);
      }
    }
  });
  // Marked in another tab: pick it up.
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) {
      verdicts = loadVerdicts();
      render();
    }
  });
  // On a phone the floating bar would cover the toolbar and the peak's sheet, so while a peak is open it
  // sits inside the sheet, above the peak's details. Desktop keeps the floating bar.
  const phone = matchMedia("(max-width: 720px)");
  const place = () => {
    if (!bar.isConnected && !document.body.classList.contains("reviewing")) return; // stopped
    const panel = document.getElementById("panel");
    const body = document.getElementById("panel-body");
    if (phone.matches && api.peak() && panel && body) {
      if (bar.nextElementSibling !== body) panel.insertBefore(bar, body);
    } else if (bar.parentElement !== document.body) document.body.append(bar);
  };
  phone.addEventListener("change", place);
  document.addEventListener("mm:change", () => {
    place();
    render();
  });
  place();
  render();
}
