// Finds English Wikipedia articles for a country's mountains via Wikidata, and stores them in
// data/links/<ISO>.wikipedia.json so normal builds work offline.
//   DoBIH countries: matched on the Wikidata "DoBIH Number" property (P6515), an exact ID match.
//   Overpass countries: matched on the OSM wikidata=Q... tag.
// Usage: node scripts/fetch-wikipedia-links.js GB
import { p, writeJson, loadCountryConfig } from "./lib/paths.js";
import { SOURCES } from "./sources/index.js";

const iso = process.argv[2];
if (!iso) { console.error("Usage: node scripts/fetch-wikipedia-links.js <ISO>"); process.exit(1); }
const cfg = loadCountryConfig(iso);
const { points } = await SOURCES[cfg.source].fetchPoints(cfg);

async function sparql(query) {
  const res = await fetch("https://query.wikidata.org/sparql?query=" + encodeURIComponent(query), {
    headers: { Accept: "application/sparql-results+json", "User-Agent": "MountainMapDataScript/0.1 (hobby project)" },
  });
  if (!res.ok) throw new Error(`Wikidata HTTP ${res.status}`);
  return (await res.json()).results.bindings;
}

const out = {};
const chunks = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
if (cfg.source === "dobih") {
  for (const chunk of chunks(points, 150)) {
    const values = chunk.map((pt) => `"${pt.sourceId}"`).join(" ");
    const rows = await sparql(`SELECT ?dobih ?article WHERE { ?item wdt:P6515 ?dobih . VALUES ?dobih { ${values} }
      ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }`);
    for (const r of rows) out[r.dobih.value] = r.article.value;
  }
} else {
  const withQ = points.filter((pt) => pt.wikidata);
  for (const chunk of chunks(withQ, 150)) {
    const values = chunk.map((pt) => `wd:${pt.wikidata}`).join(" ");
    const rows = await sparql(`SELECT ?item ?article WHERE { VALUES ?item { ${values} }
      ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }`);
    const byQ = Object.fromEntries(rows.map((r) => [r.item.value.split("/").pop(), r.article.value]));
    for (const pt of chunk) if (byQ[pt.wikidata]) out[pt.sourceId] = byQ[pt.wikidata];
  }
}
writeJson(p("data/links", `${iso}.wikipedia.json`), out);
console.log(`Found Wikipedia articles for ${Object.keys(out).length} of ${points.length} mountains.`);
