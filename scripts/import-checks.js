// Imports the owner's review notes, downloaded from the site's review mode as mountain-map-checks-*.json:
//   {"peaks": [{"id", "verdict": "looks-right" | "needs-fixing", "note", "checkedAt"}]}
// Usage: node scripts/import-checks.js <notes.json> [more.json ...]
//
// - Keeps every peak's latest verdict in data/checks.json ({"<id>": {verdict, checkedOn, note}}), so
//   build-country.js re-applies them on every rebuild. A newer verdict replaces an older one.
// - "looks-right" sets checkedOn (the date part of checkedAt) on the peak in public/data/<ISO>.json.
//   "needs-fixing" removes checkedOn and is listed as a fix request, with its note, at the end.
// - Split countries are re-split, so the lite rows and details chunks carry checkedOn too.
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { p, readJson, writeJson } from "./lib/paths.js";

const files = process.argv.slice(2);
if (!files.length) {
  console.error("Usage: node scripts/import-checks.js <mountain-map-checks-*.json> [more ...]");
  process.exit(1);
}

const checksPath = p("data", "checks.json");
const checks = readJson(checksPath, {});
const countries = readJson(p("data", "countries.json"));
const known = new Set(countries.map((c) => c.iso));
const problems = [];
let imported = 0;

for (const f of files) {
  const notes = JSON.parse(readFileSync(f, "utf8"));
  if (!Array.isArray(notes?.peaks)) throw new Error(`${f}: no "peaks" list`);
  for (const row of notes.peaks) {
    const { id, verdict, note = "", checkedAt } = row ?? {};
    const when = new Date(checkedAt);
    if (typeof id !== "string" || !known.has(id.slice(0, 2))) problems.push(`${f}: unknown peak id ${JSON.stringify(id)}`);
    else if (verdict !== "looks-right" && verdict !== "needs-fixing") problems.push(`${id}: unknown verdict ${JSON.stringify(verdict)}`);
    else if (!checkedAt || Number.isNaN(when.getTime())) problems.push(`${id}: checkedAt ${JSON.stringify(checkedAt)} is not a date`);
    else {
      const prev = checks[id];
      if (prev && prev.checkedAt > when.toISOString()) continue; // an older verdict than the one kept
      checks[id] = { verdict, checkedOn: when.toISOString().slice(0, 10), checkedAt: when.toISOString(), note: String(note) };
      imported++;
    }
  }
}

// Apply to the published country files.
const byIso = new Map();
for (const [id, c] of Object.entries(checks)) (byIso.get(id.slice(0, 2)) ?? byIso.set(id.slice(0, 2), []).get(id.slice(0, 2))).push([id, c]);
const resplit = [];
for (const [iso, rows] of byIso) {
  const file = p("public/data", `${iso}.json`);
  if (!existsSync(file)) continue;
  const peaks = readJson(file);
  const byId = new Map(peaks.map((m) => [m.id, m]));
  let changed = false;
  for (const [id, c] of rows) {
    const m = byId.get(id);
    if (!m) {
      problems.push(`${id}: not in public/data/${iso}.json`);
      continue;
    }
    const want = c.verdict === "looks-right" ? c.checkedOn : undefined;
    if (m.checkedOn !== want) {
      if (want) m.checkedOn = want;
      else delete m.checkedOn;
      changed = true;
    }
  }
  if (changed) {
    writeJson(file, peaks);
    if (countries.find((c) => c.iso === iso)?.split) resplit.push(iso);
  }
}
writeJson(checksPath, checks);
if (resplit.length) execFileSync("node", [p("scripts", "split-country.js"), ...resplit], { stdio: "inherit" });

const all = Object.entries(checks);
console.log(`Imported ${imported} verdicts. data/checks.json: ${all.filter(([, c]) => c.verdict === "looks-right").length} checked, ${all.filter(([, c]) => c.verdict === "needs-fixing").length} to fix.`);
for (const [id, c] of all.filter(([, c]) => c.verdict === "needs-fixing")) console.log(`  FIX ${id} (${c.checkedOn}): ${c.note || "(no note)"}`);
for (const msg of problems) console.warn(`  ! ${msg}`);
