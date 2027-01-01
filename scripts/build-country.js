// Builds public/data/<ISO>.json for one country.
//   1. Reads the country's rule from data/countries.json.
//   2. Loads raw summit points from the country's source adapter (scripts/sources/).
//   3. Filters by minimum height and, if set, prominence.
//   4. Merges the drafted descriptive content from data/content/<ISO>/*.json.
//   5. Adds links from data/links/<ISO>.json, <ISO>.wikipedia.json and <ISO>.camptocamp.json.
//   6. Fills empty route fields from data/routes/<ISO>.json (scripts/estimate-routes.js) and outlines
//      undrafted mountains from it (see scripts/lib/estimates.js).
// Heights and coordinates always come from the source; content files cannot override them.
// Usage: node scripts/build-country.js GB      (or: npm run build:data -- GB)
import fs from "node:fs";
import { p, readJson, writeJson, loadCountryConfig } from "./lib/paths.js";
import { SOURCES } from "./sources/index.js";
import { applyEstimate } from "./lib/estimates.js";
import { transliterate } from "./lib/translit.js";
import { gearNeeded } from "./lib/gear.js";

const PROTECTED = ["id", "name", "heightM", "heightFt", "prominenceM", "lat", "lon", "region"];
const CONTENT_FIELDS = ["difficulty", "difficultyReason", "summary", "normalRoute", "gear", "bestMonths", "seasonNotes", "hazards", "nearestTown", "contentSource", "lastUpdated"];

const EMPTY_CONTENT = () => ({
  difficulty: null,
  difficultyReason: "",
  summary: "",
  normalRoute: { start: "", parking: "", distanceKm: null, ascentM: null, typicalHours: "", description: "" },
  gear: { summer: [], winter: [] },
  bestMonths: [],
  seasonNotes: "",
  hazards: [],
  nearestTown: "",
  contentSource: "none",
  lastUpdated: "",
});

// Content files: data/content/<ISO>/batch-NN.json = { "_meta": {defaults}, "<id>": {fields}, ... }
// Shared gear lists live in data/content/<ISO>/_presets.json; an entry can say
//   "gearPreset": "scotland" and "gearExtra": { "summer": [...], "winter": [...] }
// instead of writing out the full gear lists.
export function loadContent(iso) {
  const dir = p("data/content", iso);
  const merged = {};
  if (!fs.existsSync(dir)) return merged;
  const presets = readJson(`${dir}/_presets.json`, {});
  for (const f of fs.readdirSync(dir).filter((f) => /^batch-.*\.json$/.test(f)).sort()) {
    const batch = JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8"));
    const meta = batch._meta ?? {};
    for (const [id, raw] of Object.entries(batch)) {
      if (id.startsWith("_")) continue;
      if (merged[id]) console.warn(`  ! ${id} appears in more than one content file; ${f} wins`);
      const entry = { contentSource: meta.contentSource, lastUpdated: meta.lastUpdated, ...raw };
      if (entry.gearPreset) {
        const preset = presets[entry.gearPreset];
        if (!preset) throw new Error(`${f}: ${id} uses unknown gearPreset "${entry.gearPreset}"`);
        const extra = entry.gearExtra ?? {};
        entry.gear = {
          summer: [...(extra.summer ?? []), ...preset.summer],
          winter: [...(extra.winter ?? []), ...preset.winter],
        };
      }
      delete entry.gearPreset;
      delete entry.gearExtra;
      merged[id] = { ...entry, _file: f };
    }
  }
  return merged;
}

async function main() {
  const iso = process.argv[2];
  if (!iso) {
    console.error("Usage: node scripts/build-country.js <ISO>");
    process.exit(1);
  }
  const cfg = loadCountryConfig(iso);
  const adapter = SOURCES[cfg.source];
  if (!adapter) throw new Error(`Unknown source "${cfg.source}" for ${iso}. Known: ${Object.keys(SOURCES).join(", ")}`);

  console.log(`Building ${cfg.name} (${iso}) from source "${cfg.source}"`);
  const { points, sourceDescription } = await adapter.fetchPoints(cfg);
  console.log(`  ${points.length} candidate summits from ${sourceDescription}`);

  const minM = cfg.minHeightM ?? (cfg.minHeightFt != null ? cfg.minHeightFt * 0.3048 : null);
  const kept = points.filter((pt) => {
    // A source rule can set its own minimum (DoBIH sourceOptions.extra, e.g. England's 800 m Hewitts).
    const min = pt.ruleMinM ?? minM;
    if (min != null && !(pt.heightM >= min - 1e-6)) return false;
    if (cfg.minProminenceM != null && !(pt.prominenceM >= cfg.minProminenceM) && !pt.prominenceUnknownButHigh) return false;
    return true;
  });
  console.log(`  ${kept.length} pass the rule (height >= ${minM ?? "-"} m${cfg.minProminenceM != null ? `, prominence >= ${cfg.minProminenceM} m` : ""})`);
  if (cfg.source === "overpass" && kept.length > 4000) {
    console.warn(`  ! ${kept.length} peaks: add or raise minProminenceM in data/countries.json for ${iso}.`);
  }

  const content = loadContent(iso);
  const links = readJson(p("data/links", `${iso}.json`), {});
  const wiki = readJson(p("data/links", `${iso}.wikipedia.json`), {});
  const c2c = readJson(p("data/links", `${iso}.camptocamp.json`), {});
  const photos = readJson(p("data/links", `${iso}.photos.json`), {});
  // The owner's review verdicts, imported by scripts/import-checks.js.
  const checks = readJson(p("data", "checks.json"), {});
  const usedContent = new Set();
  const routes = readJson(p("data/routes", `${iso}.json`), {});
  // Route lines live in the git-ignored cache (written by estimate-routes.js): join them back on.
  const lines = readJson(p("data/cache/lines", `${iso}.json`), null);
  if (lines) for (const [rid, line] of Object.entries(lines)) if (routes[rid]) routes[rid].line = line;
  else if (Object.values(routes).some((r) => r?.status === "ok")) console.warn(`  ! no data/cache/lines/${iso}.json: peaks get no route line (run estimate-routes.js)`);
  // Start and village names come straight from OSM; give Cyrillic and Greek ones in Latin script too.
  const tl = cfg.sourceOptions?.transliterate;
  if (tl) {
    for (const r of Object.values(routes)) {
      if (r?.start?.name) r.start.name = transliterate(r.start.name, tl);
      if (r?.start?.parking) r.start.parking = transliterate(r.start.parking, tl);
      if (r?.nearestPlace?.name) r.nearestPlace.name = transliterate(r.nearestPlace.name, tl);
    }
  }
  const presets = readJson(p("data/content", iso, "_presets.json"), {});

  const out = kept.map((pt) => {
    const id = `${iso}-${pt.sourceId}`;
    const c = content[id] ?? {};
    if (content[id]) usedContent.add(id);
    for (const k of PROTECTED) if (k in c && k !== "id") console.warn(`  ! ${id}: content file tries to set "${k}"; ignored (source data wins)`);

    const mountainLinks = [];
    const plainName = pt.name.replace(/\s*\[.*?\]\s*/g, " ").trim();
    mountainLinks.push(
      wiki[pt.sourceId]
        ? { label: wikiLabel(wiki[pt.sourceId]), url: wiki[pt.sourceId] }
        : { label: "Search Wikipedia", url: `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(plainName + " mountain")}` },
    );
    if (links.sourcePage) {
      // {sourceId} is the raw source id; {osmNodeId} is an OSM source id without its "osm" prefix.
      const url = links.sourcePage.urlTemplate.replace("{sourceId}", pt.sourceId).replace("{osmNodeId}", pt.sourceId.replace(/^osm/, ""));
      mountainLinks.push({ label: links.sourcePage.label, url });
    }
    for (const extra of c.extraLinks ?? []) mountainLinks.push(extra);
    const areaKeys = links.weatherBySection?.[pt.section] ?? links.weatherDefault ?? [];
    for (const key of areaKeys) {
      const a = links.weatherAreas[key];
      mountainLinks.push({ label: `Mountain forecast (${a.label})`, url: a.url });
    }
    if (!areaKeys.length) {
      mountainLinks.push({ label: "Mountain forecast (mountain-forecast.com search)", url: `https://www.mountain-forecast.com/search?q=${encodeURIComponent(plainName)}` });
    }

    const base = EMPTY_CONTENT();
    const merged = {};
    for (const k of CONTENT_FIELDS) merged[k] = c[k] !== undefined ? c[k] : base[k];
    merged.normalRoute = { ...base.normalRoute, ...(c.normalRoute ?? {}) };
    merged.gear = { ...base.gear, ...(c.gear ?? {}) };

    const mountain = {
      id,
      name: pt.name,
      heightM: pt.heightM,
      heightFt: pt.heightFt,
      prominenceM: pt.prominenceM,
      lat: pt.lat,
      lon: pt.lon,
      region: pt.region,
      difficulty: merged.difficulty,
      difficultyReason: merged.difficultyReason,
      summary: merged.summary,
      normalRoute: merged.normalRoute,
      gear: merged.gear,
      bestMonths: merged.bestMonths,
      seasonNotes: merged.seasonNotes,
      hazards: merged.hazards,
      nearestTown: merged.nearestTown,
      links: mountainLinks,
      contentSource: merged.contentSource,
      lastUpdated: merged.lastUpdated,
    };
    applyEstimate(mountain, routes[id], presets, c2c[id]);
    for (const l of mountain.links) l.kind ??= linkKind(l);
    // One freely licensed Commons photo (public domain, CC0 or CC BY), from fetch-commons-photos.js.
    if (photos[id]) mountain.photo = photos[id];
    if (checks[id]?.verdict === "looks-right") mountain.checkedOn = checks[id].checkedOn;
    mountain.gearNeeded = gearNeeded(mountain);
    return mountain;
  });

  out.sort((a, b) => b.heightM - a.heightM || a.name.localeCompare(b.name));
  for (const id of Object.keys(content)) if (!usedContent.has(id)) console.warn(`  ! content for ${id} (${content[id]._file}) matches no mountain`);

  writeJson(p("public/data", `${iso}.json`), out);
  const count = (cs) => out.filter((m) => m.contentSource === cs).length;
  const estimated = out.filter((m) => m.estimated).length;
  console.log(
    `  wrote public/data/${iso}.json: ${out.length} mountains, ${count("ai-drafted") + count("verified")} drafted, ` +
      `${count("generated")} outlined from map data, ${count("none")} without content; ${estimated} with estimated route figures`,
  );
}

// What a link is, for the panel: guidebook | hut | webcam | forecast | wiki | other.
function linkKind({ label = "", url = "" }) {
  const t = `${label} ${url}`;
  if (/webcam|foto-webcam|panomax|roundshot/i.test(t)) return "webcam";
  if (/forecast|meteo|weather|\byr\.no|avalanche|lawinen|bulletin/i.test(t)) return "forecast";
  if (/wikipedia\.org|wikidata\.org|wikivoyage/i.test(url)) return "wiki";
  if (/\b(hut|h(ü|ue)tte|refuge|rifugio|refugio|koca|chata|schronisko|bothy)\b/i.test(label)) return "hut";
  if (/camptocamp|hill-bagging|summitpost|peakbagger|hikr\.org|andeshandbook|guide/i.test(t)) return "guidebook";
  return "other";
}

main().catch((e) => {
  console.error(`\nERROR: ${e.message}`);
  process.exit(1);
});

function wikiLabel(url) {
  const lang = (url.match(/^https:\/\/([a-z-]+)\.wikipedia\.org/) ?? [])[1] ?? "en";
  const names = { en: "", de: "German", fr: "French", it: "Italian", sl: "Slovenian", es: "Spanish", no: "Norwegian", nb: "Norwegian", pl: "Polish", sk: "Slovak" };
  return lang === "en" ? "Wikipedia" : `Wikipedia (${names[lang] ?? lang})`;
}
