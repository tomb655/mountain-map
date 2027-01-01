// Fetches the topographic prominence (Wikidata P2660, in metres) of a country's OSM peaks that carry
// a wikidata=Q... tag, for summits whose DEM prominence is unknown (a country's or massif's highest
// point, whose key col is outside the DEM area). Wikidata is CC0.
//   Output: data/links/<ISO>.wikidata-prominence.json   Usage: node scripts/fetch-wikidata-prominence.js <ISO>
import fs from "node:fs";
import { p, writeJson } from "./lib/paths.js";

const iso = process.argv[2];
if (!iso) {
  console.error("Usage: node scripts/fetch-wikidata-prominence.js <ISO>");
  process.exit(1);
}
const cache = JSON.parse(fs.readFileSync(p("data/cache", `overpass-${iso}.json`), "utf8"));
const qs = [...new Set(cache.elements.map((e) => e.tags?.wikidata).filter((q) => /^Q\d+$/.test(q ?? "")))];
const out = {};
for (let i = 0; i < qs.length; i += 200) {
  const values = qs.slice(i, i + 200).map((q) => `wd:${q}`).join(" ");
  // psv: normalised to SI units (metres), so feet values are converted.
  const query = `SELECT ?item ?m WHERE { VALUES ?item { ${values} } ?item p:P2660/psn:P2660/wikibase:quantityAmount ?m . }`;
  let data;
  for (let attempt = 0; attempt < 6 && !data; attempt++) {
    const res = await fetch("https://query.wikidata.org/sparql", {
      method: "POST",
      headers: { Accept: "application/sparql-results+json", "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "MountainMapDataScript/0.1 (hobby project)" },
      body: "query=" + encodeURIComponent(query),
    }).catch((e) => ({ ok: false, status: e.message }));
    if (res.ok) data = await res.json();
    else {
      console.log(`  Wikidata ${res.status}, retrying`);
      await new Promise((r) => setTimeout(r, 10000 * 2 ** attempt));
    }
  }
  if (!data) throw new Error("Wikidata failed repeatedly");
  await new Promise((r) => setTimeout(r, 1000));
  for (const r of data.results.bindings) {
    const q = r.item.value.split("/").pop();
    const m = Math.round(Number(r.m.value));
    if (m > 0) out[q] = Math.max(out[q] ?? 0, m);
  }
}
writeJson(p("data/links", `${iso}.wikidata-prominence.json`), out);
console.log(`${iso}: Wikidata prominence for ${Object.keys(out).length} of ${qs.length} tagged peaks`);
