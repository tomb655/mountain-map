// Finds one freely licensed photo per peak on Wikimedia Commons, from the peak's Wikidata image (P18),
// and stores it in data/links/<ISO>.photos.json so normal builds work offline.
//   Wikidata items come from the OSM wikidata=Q... tag, or from the peak's Wikipedia article.
//   Kept: public domain, CC0, CC BY and CC BY-SA. Skipped: ND, NC, GFDL-only and Free Art licences.
// Run after build-country.js (it reads public/data/<ISO>.json): node scripts/fetch-commons-photos.js <ISO>
import { p, readJson, writeJson } from "./lib/paths.js";

const iso = process.argv[2];
if (!iso) {
  console.error("Usage: node scripts/fetch-commons-photos.js <ISO>");
  process.exit(1);
}
const UA = "MountainMapDataScript/0.1 (hobby project)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chunks = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

async function getJson(url, init = {}) {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch(url, { ...init, headers: { "User-Agent": UA, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(60000) });
      if (res.ok) return await res.json();
      console.log(`  HTTP ${res.status}, retrying`);
    } catch (e) {
      console.log(`  ${e.cause?.code ?? e.message}, retrying`);
    }
    await sleep(5000 * 2 ** attempt);
  }
  throw new Error(`failed repeatedly: ${url.slice(0, 80)}`);
}
const sparql = async (q) =>
  (
    await getJson("https://query.wikidata.org/sparql", {
      method: "POST",
      headers: { Accept: "application/sparql-results+json", "Content-Type": "application/x-www-form-urlencoded" },
      body: "query=" + encodeURIComponent(q),
    })
  ).results.bindings;

const peaks = readJson(p("public/data", `${iso}.json`), null);
if (!peaks) throw new Error(`public/data/${iso}.json not found: build the country first`);
const osm = readJson(p("data/cache", `overpass-${iso}.json`), { elements: [] });
const qByNode = new Map(osm.elements.filter((e) => e.tags?.wikidata).map((e) => [`osm${e.id}`, e.tags.wikidata.split(";")[0].trim()]));

// Wikidata item per peak: the OSM tag first, otherwise the item behind its Wikipedia article.
const qOf = new Map();
const byArticle = new Map();
for (const m of peaks) {
  const sid = m.id.slice(iso.length + 1);
  const q = qByNode.get(sid);
  if (q && /^Q\d+$/.test(q)) qOf.set(m.id, q);
  else {
    const w = m.links.find((l) => /wikipedia\.org\/wiki\//.test(l.url));
    if (w) byArticle.set(w.url, m.id);
  }
}
for (const chunk of chunks([...byArticle.keys()], 100)) {
  const values = chunk.map((u) => `<${encodeURI(decodeURI(u))}>`).join(" ");
  for (const r of await sparql(`SELECT ?article ?item WHERE { VALUES ?article { ${values} } ?article schema:about ?item . }`)) {
    const id = byArticle.get(r.article.value) ?? byArticle.get(decodeURI(r.article.value));
    if (id) qOf.set(id, r.item.value.split("/").pop());
  }
}

// P18 image file names.
const fileOf = new Map();
const idsByQ = new Map();
for (const [id, q] of qOf) idsByQ.set(q, [...(idsByQ.get(q) ?? []), id]);
for (const chunk of chunks([...idsByQ.keys()], 200)) {
  const rows = await sparql(`SELECT ?item ?img WHERE { VALUES ?item { ${chunk.map((q) => `wd:${q}`).join(" ")} } ?item wdt:P18 ?img . }`);
  for (const r of rows) {
    const q = r.item.value.split("/").pop();
    const file = decodeURIComponent(r.img.value.split("/Special:FilePath/").pop()).replace(/_/g, " ");
    for (const id of idsByQ.get(q) ?? []) if (!fileOf.has(id)) fileOf.set(id, file);
  }
}

// Licence, author and URLs from Commons; keep attribution-only licences.
// Shown unchanged with author, licence and a link to the Commons page, which is the attribution
// CC BY and CC BY-SA ask for. No-derivatives, non-commercial, GFDL and Free Art licences are skipped.
const ALLOWED = /^(cc0|public domain|pd\b|pd-|cc[ -]by([ -]sa)?([ -]\d|$)|attribution( share ?alike)?$)/i;
const RESTRICTED = /\b(nd|nc)\b|non-?commercial|no ?deriv|gfdl|fal\b/i;
const strip = (html) => (html ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
const info = new Map();
for (const chunk of chunks([...new Set(fileOf.values())], 50)) {
  const titles = chunk.map((f) => `File:${f}`).join("|");
  const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=500&titles=${encodeURIComponent(titles)}`;
  const data = await getJson(url);
  const norm = new Map((data.query?.normalized ?? []).map((n) => [n.to, n.from]));
  for (const page of Object.values(data.query?.pages ?? {})) {
    const ii = page.imageinfo?.[0];
    if (!ii) continue;
    const md = ii.extmetadata ?? {};
    const license = strip(md.LicenseShortName?.value);
    if (!ALLOWED.test(license) || RESTRICTED.test(license)) continue;
    // Commons only serves standard thumbnail widths (640 px gives HTTP 400; 500 px works) and now
    // returns them on thumb.wikimedia.org; the same path works on upload.wikimedia.org.
    const thumb = (ii.thumburl ?? "").split("?")[0].replace(/^https:\/\/thumb\.wikimedia\.org\//, "https://upload.wikimedia.org/");
    if (!/^https:\/\/upload\.wikimedia\.org\//.test(ii.url) || !/^https:\/\/upload\.wikimedia\.org\//.test(thumb)) continue;
    const title = (norm.get(page.title) ?? page.title).replace(/^File:/, "");
    info.set(title, {
      url: ii.url.split("?")[0],
      thumb,
      author: strip(md.Artist?.value) || "Unknown author",
      license,
      page: ii.descriptionurl,
    });
  }
  await sleep(1000);
}

const out = { _meta: { generated: new Date().toISOString().slice(0, 10), source: "Wikidata P18 image; licence and author from Wikimedia Commons" } };
for (const [id, file] of fileOf) {
  const ph = info.get(file) ?? info.get(file.replace(/ /g, "_"));
  if (ph) out[id] = ph;
}
writeJson(p("data/links", `${iso}.photos.json`), out);
console.log(`${iso}: ${qOf.size} peaks with a Wikidata item, ${fileOf.size} with an image, ${Object.keys(out).length - 1} freely licensed photos -> data/links/${iso}.photos.json`);
