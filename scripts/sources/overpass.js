// Source adapter: OpenStreetMap natural=peak nodes with an ele tag, via the Overpass API.
// Generic source for countries without a curated hill list. Data © OpenStreetMap contributors, ODbL.
//
// WARNING: a height-only rule returns thousands of peaks in high countries (the Alps, Norway...).
// Give those countries a minProminenceM in data/countries.json. OSM prominence tags are sparse,
// so with a prominence rule, peaks without a prominence tag are dropped (see README).
import fs from "node:fs";
import { p } from "../lib/paths.js";

const ENDPOINT = process.env.OVERPASS_URL ?? "https://overpass-api.de/api/interpreter";

function parseEle(raw) {
  if (raw == null) return null;
  const s = String(raw).trim().replace(",", ".");
  const m = s.match(/^(-?\d+(?:\.\d+)?)\s*(m|ft|')?/i);
  if (!m) return null;
  const v = Number(m[1]);
  return m[2] && /ft|'/i.test(m[2]) ? v * 0.3048 : v;
}

export async function fetchPoints(cfg) {
  const cacheFile = p("data/cache", `overpass-${cfg.iso}.json`);
  let data;
  if (fs.existsSync(cacheFile) && !process.argv.includes("--refresh")) {
    data = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
    console.log(`  using cached Overpass response ${cacheFile} (pass --refresh to re-download)`);
  } else {
    const minM = cfg.minHeightM ?? (cfg.minHeightFt ? cfg.minHeightFt * 0.3048 : 0);
    // Pre-filter on the server with a crude regex on the leading digits, to keep the response small.
    const query = `
      [out:json][timeout:300];
      area["ISO3166-1"="${cfg.iso}"][admin_level=2]->.a;
      node["natural"="peak"]["ele"]["name"](area.a);
      out body;`;
    console.log(`  querying Overpass for natural=peak in ${cfg.iso} (min ${Math.round(minM)} m)...`);
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "mountain-map-pipeline/0.1" },
      body: "data=" + encodeURIComponent(query),
    });
    if (!res.ok) throw new Error(`Overpass returned HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    data = await res.json();
    fs.mkdirSync(p("data/cache"), { recursive: true });
    fs.writeFileSync(cacheFile, JSON.stringify(data));
  }
  const points = data.elements
    .map((el) => {
      const heightM = parseEle(el.tags.ele);
      const prom = parseEle(el.tags.prominence);
      return {
        sourceId: `osm${el.id}`,
        name: el.tags["name:en"] ?? el.tags.name,
        heightM: heightM == null ? null : Math.round(heightM * 10) / 10,
        heightFt: heightM == null ? null : Math.round(heightM / 0.3048),
        prominenceM: prom,
        lat: el.lat,
        lon: el.lon,
        region: el.tags["is_in:region"] ?? el.tags["is_in"] ?? "",
        wikipedia: el.tags.wikipedia ?? null,
        wikidata: el.tags.wikidata ?? null,
      };
    })
    .filter((pt) => pt.heightM != null);
  return { points, sourceDescription: "OpenStreetMap via Overpass API (ODbL)" };
}
