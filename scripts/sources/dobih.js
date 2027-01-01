// Source adapter: Database of British and Irish Hills (DoBIH), https://www.hills-database.co.uk
// Reads the Access database (DoBIH_v*.mdb) or the CSV export (DoBIH_v*.csv) from data/raw/.
// Licence: CC BY 4.0. Heights, prominence (Drop) and coordinates are copied as-is.
import fs from "node:fs";
import path from "node:path";
import MDBReader from "mdb-reader";
import { p } from "../lib/paths.js";

const RAW_DIR = p("data/raw");

function findRawFile() {
  if (!fs.existsSync(RAW_DIR)) return null;
  const files = fs.readdirSync(RAW_DIR).filter((f) => /^DoBIH.*\.(mdb|csv)$/i.test(f)).sort();
  // Prefer the newest version; prefer .mdb over .csv for the same version (it has area names).
  files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }) || (a.endsWith(".mdb") ? 1 : -1));
  return files.length ? path.join(RAW_DIR, files[files.length - 1]) : null;
}

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [header, ...data] = rows;
  return data.filter((r) => r.length > 1).map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), r[i]])));
}

function loadMdb(file) {
  const reader = new MDBReader(fs.readFileSync(file));
  const hills = reader.getTable("Hills").getData();
  const areas = Object.fromEntries(reader.getTable("Areas").getData().map((a) => [a.Arearef, a.Areaname]));
  // Section areas have refs like "M04A" and names like "04A: Fort William to Loch Treig and Loch Leven".
  // County areas have refs like "C112" (Kerry). A hill on a county boundary links to both counties.
  const sectionOf = {};
  const countiesOf = {};
  for (const link of reader.getTable("Arealink").getData()) {
    if (/^M\d\d[A-Z]$/.test(link.Arearef) && !link.Alt_Area) sectionOf[link.Hillnumber] = areas[link.Arearef];
    if (/^C\d+$/.test(link.Arearef)) (countiesOf[link.Hillnumber] ??= []).push(areas[link.Arearef]);
  }
  return hills.map((h) => ({ ...h, sectionName: sectionOf[h.Hillnumber] ?? null, counties: countiesOf[h.Hillnumber] ?? [] }));
}

function loadCsv(file) {
  // The CSV export uses the same column names as the Hills table (Number, Name, Metres, Feet, Drop, Latitude, Longitude, Classification, Country, Section...).
  return parseCsv(fs.readFileSync(file, "latin1")).map((r) => ({
    Hillnumber: Number(r.Number ?? r.Hillnumber),
    Hillname: r.Name ?? r.Hillname,
    _Section: r.Section,
    Classification: r.Classification,
    Metres: Number(r.Metres),
    Feet: Number(r.Feet),
    Drop: r.Drop === "" ? null : Number(r.Drop),
    Latitude: Number(r.Latitude),
    Longitude: Number(r.Longitude),
    Country: r.Country,
    sectionName: r["Section name"] ? `${r.Section}: ${r["Section name"]}` : null,
  }));
}

/**
 * @returns {{ points: object[], sourceDescription: string }}
 */
export function fetchPoints(cfg) {
  const file = findRawFile();
  if (!file) {
    throw new Error(
      [
        "DoBIH data not found.",
        "Download the full database from https://www.hills-database.co.uk/downloads.html",
        "(either the Access file hillmdb.zip or the CSV hillcsv.zip), unzip it, and put",
        "DoBIH_vXX_X.mdb (or DoBIH_vXX_X.csv) in data/raw/. Then run this script again.",
      ].join("\n  "),
    );
  }
  const rows = file.endsWith(".mdb") ? loadMdb(file) : loadCsv(file);
  // classes: keep hills in any of these DoBIH classes; null keeps every class (use the height/prominence rule instead).
  // countries: DoBIH country codes (S, E, W, I, ...).
  // excludeCounties: drop hills whose counties are ALL in this list (a border summit with one county outside it stays).
  //   Needs the .mdb file, which has county links; the CSV does not.
  const { classes = ["M"], countries = null, excludeCounties = null } = cfg.sourceOptions ?? {};
  if (excludeCounties && !file.endsWith(".mdb")) throw new Error("sourceOptions.excludeCounties needs the DoBIH .mdb file (the CSV has no county links).");
  // extra: more rules, each {classes, countries, minHeightM}, whose hills are added with their own
  //   height minimum (e.g. England's Hewitts of 800 m+ alongside the 3,000 ft Munros and Furths).
  const { extra = [] } = cfg.sourceOptions ?? {};
  const matches = (h, rule) => {
    const cls = String(h.Classification ?? "").split(",").map((c) => c.trim());
    if (rule.classes && !rule.classes.some((c) => cls.includes(c))) return false;
    if (rule.countries && !rule.countries.includes(h.Country)) return false;
    return true;
  };
  const ruleMin = new Map();
  const selected = rows.filter((h) => {
    if (excludeCounties && h.counties.length && h.counties.every((c) => excludeCounties.includes(c))) return false;
    if (matches(h, { classes, countries })) return true;
    const rule = extra.find((r) => matches(h, r) && h.Metres >= (r.minHeightM ?? 0) - 1e-6);
    if (rule) ruleMin.set(h.Hillnumber, rule.minHeightM ?? 0);
    return !!rule;
  });
  const points = selected.map((h) => ({
    sourceId: String(h.Hillnumber),
    name: h.Hillname,
    heightM: h.Metres,
    heightFt: h.Feet,
    prominenceM: h.Drop ?? null,
    lat: h.Latitude,
    lon: h.Longitude,
    region: h.sectionName ? h.sectionName.replace(/^\d+[A-Z]?:\s*/, "") : `Section ${h._Section}`,
    section: h.sectionName ? h.sectionName.split(":")[0] : String(h._Section),
    subCountry: h.Country,
    classes: String(h.Classification ?? "").split(","),
    counties: h.counties ?? [],
    ...(ruleMin.has(h.Hillnumber) ? { ruleMinM: ruleMin.get(h.Hillnumber) } : {}),
  }));
  return { points, sourceDescription: `DoBIH (${path.basename(file)})` };
}
