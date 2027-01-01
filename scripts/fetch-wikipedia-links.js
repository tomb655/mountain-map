// Finds English Wikipedia articles for a country's mountains via Wikidata, and stores them in
// data/links/<ISO>.wikipedia.json so normal builds work offline.
//   DoBIH countries: matched on the Wikidata "DoBIH Number" property (P6515), an exact ID match.
//   Overpass countries: matched on the OSM wikidata=Q... tag.
// Usage: node scripts/fetch-wikipedia-links.js GB
import { p, writeJson, loadCountryConfig } from "./lib/paths.js";
import { SOURCES } from "./sources/index.js";
import { transliterate } from "./lib/translit.js";

const iso = process.argv[2];
if (!iso) { console.error("Usage: node scripts/fetch-wikipedia-links.js <ISO>"); process.exit(1); }
const cfg = loadCountryConfig(iso);
const { points } = await SOURCES[cfg.source].fetchPoints(cfg);

async function sparql(query) {
  // POST with retries: the public endpoint rate-limits and connections sometimes drop.
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch("https://query.wikidata.org/sparql", {
        method: "POST",
        headers: { Accept: "application/sparql-results+json", "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "MountainMapDataScript/0.1 (hobby project)" },
        body: "query=" + encodeURIComponent(query),
      });
      if (res.ok) return (await res.json()).results.bindings;
      console.log(`  Wikidata HTTP ${res.status}, retrying`);
    } catch (e) {
      console.log(`  Wikidata ${e.cause?.code ?? e.message}, retrying`);
    }
    await new Promise((r) => setTimeout(r, 10000 * 2 ** attempt));
  }
  throw new Error("Wikidata failed repeatedly");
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
// Fallback for summits with no exact ID match (common in Ireland, where few Wikidata items carry a DoBIH number):
// look for a Wikidata mountain/hill with an English article within 1 km of the summit AND a matching name.
// Both conditions must hold, so a nearby but different hill is not linked.
const minM = cfg.minHeightM ?? (cfg.minHeightFt != null ? cfg.minHeightFt * 0.3048 : 0);
async function nearby(lang) {
const wanted = points.filter((pt) => !out[pt.sourceId] && pt.heightM >= minM && (cfg.minProminenceM == null || pt.prominenceM >= cfg.minProminenceM));
if (wanted.length && !process.argv.includes("--no-nearby")) {
  const lats = wanted.map((pt) => pt.lat), lons = wanted.map((pt) => pt.lon);
  const pad = 0.02;
  const rows = await sparql(`SELECT ?item ?article ?label ?coord WHERE {
    SERVICE wikibase:box { ?item wdt:P625 ?coord .
      bd:serviceParam wikibase:cornerSouthWest "Point(${Math.min(...lons) - pad} ${Math.min(...lats) - pad})"^^geo:wktLiteral .
      bd:serviceParam wikibase:cornerNorthEast "Point(${Math.max(...lons) + pad} ${Math.max(...lats) + pad})"^^geo:wktLiteral . }
    ?item wdt:P31 ?type . VALUES ?type { wd:Q8502 wd:Q54050 wd:Q207326 wd:Q1595289 wd:Q740445 }
    ?article schema:about ?item ; schema:isPartOf <https://${lang}.wikipedia.org/> .
    ?item rdfs:label ?label . FILTER(LANG(?label) = "${lang}") }`);
  const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(mountain|mount|hill|the)\b/g, "").replace(/[^a-z]/g, "");
  // Name variants: the full name, bracketed alternatives, and each part of "Massif - Summit" names.
  const names = (s) => {
    const plain = s.replace(/\s*\[.*?\]\s*/g, " ").trim();
    return [s, plain, ...[...s.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]), ...plain.split(/\s+-\s+/)].map(norm).filter((n) => n.length >= 3);
  };
  const km = (a, b, c, d) => { const r = Math.PI / 180, x = (d - b) * r * Math.cos(((a + c) / 2) * r), y = (c - a) * r; return Math.hypot(x, y) * 6371; };
  const cands = rows
    .map((r) => { const m = r.coord.value.match(/Point\(([-\d.eE]+) ([-\d.eE]+)\)/); return m && { article: r.article.value, label: transliterate(r.label.value, cfg.sourceOptions?.transliterate), lon: +m[1], lat: +m[2] }; })
    .filter(Boolean);
  let added = 0;
  for (const pt of wanted) {
    const mine = names(pt.name);
    const hit = cands
      .filter((c) => km(pt.lat, pt.lon, c.lat, c.lon) <= 1 && names(c.label).some((n) => mine.some((m) => m === n || m.startsWith(n) || n.startsWith(m))))
      .sort((a, b) => km(pt.lat, pt.lon, a.lat, a.lon) - km(pt.lat, pt.lon, b.lat, b.lon))[0];
    if (hit) { out[pt.sourceId] = hit.article; added++; console.log(`  nearby match: ${pt.name} -> ${hit.label}`); }
  }
  console.log(`Nearby name+position matching (${lang}) added ${added} of ${wanted.length} unmatched summits.`);
}
}
await nearby("en");
// Local-language fallback (sourceOptions.wikiFallback, e.g. "de"): many Alpine peaks only have an
// article in the local Wikipedia. Stored in the same file; the build labels them by language.
const fb = cfg.sourceOptions?.wikiFallback;
if (fb && cfg.source !== "dobih") {
  const missing = points.filter((pt) => pt.wikidata && !out[pt.sourceId]);
  let added = 0;
  for (const chunk of chunks(missing, 150)) {
    const values = chunk.map((pt) => `wd:${pt.wikidata}`).join(" ");
    const rows = await sparql(`SELECT ?item ?article WHERE { VALUES ?item { ${values} }
      ?article schema:about ?item ; schema:isPartOf <https://${fb}.wikipedia.org/> . }`);
    const byQ = Object.fromEntries(rows.map((r) => [r.item.value.split("/").pop(), r.article.value]));
    for (const pt of chunk) if (byQ[pt.wikidata]) (out[pt.sourceId] = byQ[pt.wikidata]), added++;
  }
  console.log(`Added ${added} ${fb}.wikipedia.org articles for summits without an English one.`);
  // Many local peaks carry no wikidata tag in OSM: match those by name and position too.
  await nearby(fb);
}
writeJson(p("data/links", `${iso}.wikipedia.json`), out);
console.log(`Found Wikipedia articles for ${Object.keys(out).length} of ${points.length} mountains.`);
