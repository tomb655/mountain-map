// Validates every public/data/<ISO>.json against the mountain schema.
//   Errors (exit code 1): missing fields, wrong types, bad enum values, duplicate ids,
//                         coordinates outside the country, heights/coordinates that differ from the source.
//   Warnings: empty fields (allowed: "leave it empty rather than guess"), undrafted mountains,
//             summaries that aren't 2-3 sentences.
// Usage: node scripts/validate.js [ISO ...] [--quiet]
import fs from "node:fs";
import { p, readJson } from "./lib/paths.js";
import { countryFeature, pointInFeature, distanceToFeatureKm } from "./lib/geo.js";
import { SOURCES } from "./sources/index.js";

const args = process.argv.slice(2);
const quiet = args.includes("--quiet");
const isoArgs = args.filter((a) => !a.startsWith("--"));
const configs = readJson(p("data/countries.json"), []);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const BORDER_TOLERANCE_KM = 2; // Natural Earth 1:50m coastlines are generalised; allow summits just outside them.

let errors = 0;
let warnings = 0;

function check(iso) {
  const file = p("public/data", `${iso}.json`);
  const errs = [];
  const warns = [];
  const err = (id, msg) => errs.push(`${id}: ${msg}`);
  const warn = (id, msg) => warns.push(`${id}: ${msg}`);

  const cfg = configs.find((c) => c.iso === iso);
  if (!cfg) err(iso, "no entry in data/countries.json");
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    err(iso, `cannot read ${file}: ${e.message}`);
    return report(iso, errs, warns, 0);
  }
  if (!Array.isArray(data)) {
    err(iso, "file must contain an array of mountains");
    return report(iso, errs, warns, 0);
  }

  const feature = countryFeature(iso);
  if (!feature) err(iso, "country not found in public/geo/countries.geojson");

  const isStr = (v) => typeof v === "string";
  const isNum = (v) => typeof v === "number" && Number.isFinite(v);
  const isNumOrNull = (v) => v === null || isNum(v);
  const isStrArr = (v) => Array.isArray(v) && v.every(isStr);

  const seenIds = new Map();
  const seenCoords = new Map();

  data.forEach((m, i) => {
    const id = m?.id ?? `#${i}`;
    const need = (key, ok, type, obj = m, prefix = "") => {
      if (!(key in obj)) return err(id, `missing field "${prefix}${key}"`), false;
      if (!ok(obj[key])) return err(id, `"${prefix}${key}" should be ${type}, got ${JSON.stringify(obj[key])?.slice(0, 60)}`), false;
      return true;
    };
    const empty = (key, v) => {
      if (v === "" || v === null || (Array.isArray(v) && v.length === 0)) warn(id, `"${key}" is empty`);
    };

    // Identity + source fields
    need("id", (v) => isStr(v) && v.startsWith(`${iso}-`), `a string starting "${iso}-"`);
    need("name", (v) => isStr(v) && v.trim().length > 0, "a non-empty string");
    need("heightM", isNum, "a number");
    need("heightFt", isNum, "a number");
    need("prominenceM", isNumOrNull, "a number or null");
    need("lat", (v) => isNum(v) && v >= -90 && v <= 90, "a latitude");
    need("lon", (v) => isNum(v) && v >= -180 && v <= 180, "a longitude");
    need("region", isStr, "a string");
    if (isNum(m.heightM) && isNum(m.heightFt) && Math.abs(m.heightM * 3.28084 - m.heightFt) > 3) {
      warn(id, `heightFt ${m.heightFt} does not match heightM ${m.heightM}`);
    }

    // Descriptive content
    const drafted = ["ai-drafted", "verified", "generated"].includes(m.contentSource);
    need("contentSource", (v) => ["ai-drafted", "verified", "generated", "none"].includes(v), '"ai-drafted", "verified", "generated" or "none"');
    if ("estimated" in m && !(Array.isArray(m.estimated) && m.estimated.every((k) => ["distanceKm", "ascentM", "typicalHours"].includes(k)))) err(id, '"estimated" should list distanceKm, ascentM and/or typicalHours');
    if (m.estimated && typeof m.estimateBasis !== "string") err(id, '"estimateBasis" should explain the estimate');
    if (m.contentSource === "none") warn(id, "no descriptive content drafted yet");
    const LEVELS = ["easy", "moderate", "challenging", "serious", "technical"];
    // Generated outlines may leave the difficulty unrated when there is no route to grade.
    const mustRate = drafted && m.contentSource !== "generated";
    need("difficulty", (v) => (mustRate ? LEVELS.includes(v) : v === null || LEVELS.includes(v)), `one of ${LEVELS.join(", ")}${mustRate ? "" : " or null"}`);
    need("gearNeeded", (v) => Array.isArray(v) && v.every((k) => ["helmet", "viaFerrata", "crampons", "rope"].includes(k)), "a list of helmet, viaFerrata, crampons, rope");
    if (need("difficultyReason", isStr, "a string") && drafted && m.difficulty) {
      if (!m.difficultyReason.trim()) err(id, "difficultyReason is required when a difficulty is set");
      else if (m.difficultyReason.length > 220) warn(id, "difficultyReason should be one line");
    }
    if (need("summary", isStr, "a string") && drafted) {
      empty("summary", m.summary);
      const sentences = (m.summary.match(/[.!?](\s|$)/g) ?? []).length;
      if (m.summary && (sentences < 2 || sentences > 3)) warn(id, `summary has ${sentences} sentences (want 2-3)`);
    }
    if (need("normalRoute", (v) => v && typeof v === "object" && !Array.isArray(v), "an object")) {
      const r = m.normalRoute;
      need("start", isStr, "a string", r, "normalRoute.");
      need("parking", isStr, "a string", r, "normalRoute.");
      need("distanceKm", (v) => v === null || (isNum(v) && v > 0 && v < 100), "a number of km or null", r, "normalRoute.");
      need("ascentM", (v) => v === null || (isNum(v) && v > 0 && v < 5000), "a number of metres or null", r, "normalRoute.");
      need("typicalHours", isStr, 'a string like "6-8"', r, "normalRoute.");
      need("description", isStr, "a string", r, "normalRoute.");
      if (drafted) for (const k of ["start", "parking", "distanceKm", "ascentM", "typicalHours", "description"]) empty(`normalRoute.${k}`, r[k]);
      if (isNum(r.ascentM) && isNum(m.heightM) && r.ascentM < m.heightM * 0.3) warn(id, `ascent ${r.ascentM} m looks low for a ${m.heightM} m summit`);
    }
    if (need("gear", (v) => v && typeof v === "object", "an object")) {
      need("summer", isStrArr, "an array of strings", m.gear, "gear.");
      need("winter", isStrArr, "an array of strings", m.gear, "gear.");
      if (drafted) { empty("gear.summer", m.gear.summer); empty("gear.winter", m.gear.winter); }
    }
    if (need("bestMonths", isStrArr, "an array of month abbreviations")) {
      for (const mo of m.bestMonths) if (!MONTHS.includes(mo)) err(id, `bestMonths has "${mo}" (use ${MONTHS.join(", ")})`);
      if (drafted) empty("bestMonths", m.bestMonths);
    }
    if (need("seasonNotes", isStr, "a string") && drafted) empty("seasonNotes", m.seasonNotes);
    if (need("hazards", isStrArr, "an array of strings") && drafted) empty("hazards", m.hazards);
    if (need("nearestTown", isStr, "a string") && drafted) empty("nearestTown", m.nearestTown);
    if (need("links", (v) => Array.isArray(v) && v.every((l) => l && isStr(l.label) && isStr(l.url)), "an array of {label, url}")) {
      for (const l of m.links) if (!/^https:\/\/[^\s]+$/.test(l.url)) err(id, `link "${l.label}" is not an https URL: ${l.url}`);
      if (!m.links.some((l) => /wikipedia\.org/.test(l.url))) err(id, "links: no Wikipedia link");
      if (!m.links.some((l) => /forecast/i.test(l.label))) err(id, "links: no mountain weather forecast link");
      if (m.links.length < 3) err(id, "links: need Wikipedia, a route/hill page and a forecast");
    }
    need("lastUpdated", (v) => (drafted ? /^\d{4}-\d{2}-\d{2}$/.test(v) : v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v)), "a YYYY-MM-DD date");

    // Duplicates
    if (seenIds.has(m.id)) err(id, `duplicate id (also at index ${seenIds.get(m.id)})`);
    else seenIds.set(m.id, i);
    const ck = `${m.lat},${m.lon}`;
    if (seenCoords.has(ck)) warn(id, `same coordinates as ${seenCoords.get(ck)}`);
    else seenCoords.set(ck, m.id);

    // Inside the country?
    if (feature && isNum(m.lat) && isNum(m.lon) && !pointInFeature(m.lon, m.lat, feature)) {
      const d = distanceToFeatureKm(m.lon, m.lat, feature);
      // Countries whose summits sit on the border (e.g. the Swiss-Italian crest) can set a wider
      // borderToleranceKm in data/countries.json; Natural Earth 1:50m borders are generalised.
      const tol = cfg?.borderToleranceKm ?? BORDER_TOLERANCE_KM;
      if (d > tol) err(id, `coordinates (${m.lat}, ${m.lon}) are ${d.toFixed(1)} km outside ${iso}`);
      else warn(id, `coordinates are just outside the generalised ${iso} border (${d.toFixed(2)} km)`);
    }
  });

  return report(iso, errs, warns, data.length, data, cfg);
}

async function compareWithSource(iso, data, cfg) {
  // Guard against invented or adjusted heights/coordinates: they must equal the source values exactly.
  const adapter = SOURCES[cfg?.source];
  if (!adapter) return [];
  let points;
  try {
    ({ points } = await adapter.fetchPoints(cfg));
  } catch {
    console.log(`  (source data for ${iso} not available locally; skipped the height/coordinate cross-check)`);
    return [];
  }
  const bySource = new Map(points.map((pt) => [`${iso}-${pt.sourceId}`, pt]));
  const out = [];
  for (const m of data) {
    const pt = bySource.get(m.id);
    if (!pt) { out.push(`${m.id}: not found in the source data`); continue; }
    for (const k of ["name", "heightM", "heightFt", "prominenceM", "lat", "lon"]) {
      if (pt[k] !== m[k]) out.push(`${m.id}: ${k} is ${JSON.stringify(m[k])} but the source says ${JSON.stringify(pt[k])}`);
    }
  }
  return out;
}

const pending = [];
function report(iso, errs, warns, count, data, cfg) {
  pending.push({ iso, errs, warns, count, data, cfg });
}

const isos = isoArgs.length
  ? isoArgs
  : fs.readdirSync(p("public/data")).filter((f) => /^[A-Z]{2}\.json$/.test(f)).map((f) => f.slice(0, 2));
for (const iso of isos) check(iso);

for (const r of pending) {
  if (r.data) r.errs.push(...(await compareWithSource(r.iso, r.data, r.cfg)));
  errors += r.errs.length;
  warnings += r.warns.length;
  const drafted = r.data ? r.data.filter((m) => m.contentSource !== "none").length : 0;
  console.log(`\n${r.iso}: ${r.count} mountains, ${drafted} drafted — ${r.errs.length} error(s), ${r.warns.length} warning(s)`);
  for (const e of r.errs) console.log(`  ERROR ${e}`);
  if (!quiet) {
    const shown = r.warns.filter((w) => !w.endsWith("no descriptive content drafted yet"));
    const undrafted = r.warns.length - shown.length;
    for (const w of shown) console.log(`  warn  ${w}`);
    if (undrafted) console.log(`  warn  ${undrafted} mountains have no descriptive content yet`);
  }
}
console.log(`\n${errors === 0 ? "PASS" : "FAIL"}: ${errors} error(s), ${warnings} warning(s)`);
process.exit(errors === 0 ? 0 : 1);
