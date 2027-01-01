// Source adapter: OpenStreetMap natural=peak nodes with an ele tag, via the Overpass API.
// Generic source for countries without a curated hill list. Data © OpenStreetMap contributors, ODbL.
//
// WARNING: a height-only rule returns thousands of peaks in high countries (the Alps, Norway...).
// Give those countries a minProminenceM in data/countries.json. OSM prominence tags are sparse,
// so with a prominence rule, peaks without a prominence tag are dropped -- unless the country sets
// sourceOptions.prominence = "dem", which computes prominence for every peak from the free
// Copernicus DEM (see scripts/lib/prominence.js).
//
// sourceOptions (all optional):
//   prominence: "dem"          compute prominence from the Copernicus DEM instead of OSM tags
//   demResolution: 30 | 90     DEM resolution in metres (default 30)
//   nameTags: ["name:sl", ...] tags to try for the name, in order (default name:en, then name)
//   transliterate: "bg" | "el" turns Cyrillic or Greek names into Latin script (scripts/lib/translit.js)
//   regions: [{ name, minLat, maxLat, minLon, maxLon } or { name, polygon: [[lon, lat], ...] }, ...]
//            first match gives the region
import { transliterate } from "../lib/translit.js";

// Where OSM names drop a generic word that the Wikipedia title keeps ("Ruivo" for "Pico Ruivo"), use the
// title (sourceOptions.nameFromWikipedia; only when the title is the name with words in front).
const wikiName = (tags, n) => {
  const title = (tags.wikipedia ?? "").replace(/^[a-z-]+:/, "").replace(/_/g, " ");
  return title.length > n.length && title.endsWith(" " + n) && !/[()]/.test(title) ? title : n;
};
// "Kota 2500", "Sommet 2931", "Quota 3000": the number is the name, so it stays.
const GENERIC = /^(kota|kote|cota|quota|sommet|summit|peak|point|punta|pic|pico|pizzo|cima|vrh|vârf|varf|tepe|höhe|hohe|gipfel|top|vrv|maja|mali|kuppe)$/i;
// Unicode Roman numerals (Ⅰ Ⅱ Ⅲ...), as in "Ngozumpa Kang Ⅰ", written with plain letters.
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const titleIfLower = (n) => (n === n.toLowerCase() ? n.replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : n);
import fs from "node:fs";
import { p } from "../lib/paths.js";
import { computeProminence } from "../lib/prominence.js";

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
  const opts = cfg.sourceOptions ?? {};
  const nameTags = opts.nameTags ?? ["name:en", "name"];
  // A region is a box ({minLat, maxLat, minLon, maxLon}, any may be omitted) or a polygon
  // ({polygon: [[lon, lat], ...]}). The first match wins.
  const inPoly = (lat, lon, ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const regionFor = (lat, lon) =>
    (opts.regions ?? []).find((r) =>
      r.polygon
        ? inPoly(lat, lon, r.polygon)
        : !(lat < (r.minLat ?? -90) || lat > (r.maxLat ?? 90) || lon < (r.minLon ?? -180) || lon > (r.maxLon ?? 180)),
    )?.name;
  let points = data.elements
    .map((el) => {
      const heightM = parseEle(el.tags.ele);
      const prom = parseEle(el.tags.prominence);
      return {
        sourceId: `osm${el.id}`,
        // Some mappers append the height to the name ("Profitis Ilias 2299m"); the height has its own field.
        // OSM multi-values ("A;B") keep the first; all-lowercase names are capitalised.
        name: (opts.nameFromWikipedia ? wikiName : (_t, n) => n)(el.tags, titleIfLower(transliterate((nameTags.map((t) => el.tags[t]).find(Boolean) ?? el.tags.name).split(/[;|]/)[0].replace(/^[\p{Script=Han}\s]+(?=[\p{Script=Latin}\p{Script=Cyrillic}])/u, "").replace(/\s+/g, " ").trim().normalize("NFC").replace(/[\u2160-\u216B]/g, (c) => ROMAN[c.charCodeAt(0) - 0x2160]).replace(/(\p{Ll})(I{1,3}|IV|V|VI{0,3})$/u, "$1 $2"), opts.transliterate)).replace(/^(.+?)\s*\(?\d{3,4}(?:[.,]\d+)?\s?(?:m|metr|metre|metres|meter|meters|м)?\)?$/i, (all, rest) => (GENERIC.test(rest) ? all : rest)).replace(/\s*\(B\d+(?:\/[IVXL]+)?\)$/, "")
          // Bilingual names become "Rudoka / Rudoka" once transliterated: keep one copy.
          .replace(/^(.+?)(?:\s*\/\s*|\s+)\1$/iu, "$1")
          // "pik Maksima Gorkogo", "tron Petra Pervogo": capitalise the first letter.
          .replace(/^\p{Ll}/u, (c) => c.toUpperCase())),
        heightM: heightM == null ? null : Math.round(heightM * 10) / 10,
        heightFt: heightM == null ? null : Math.round(heightM / 0.3048),
        prominenceM: prom,
        lat: el.lat,
        lon: el.lon,
        region: regionFor(el.lat, el.lon) ?? el.tags["is_in:region"] ?? el.tags["is_in"] ?? "",
        wikipedia: el.tags.wikipedia ?? null,
        wikidata: el.tags.wikidata ?? null,
      };
    })
    .filter((pt) => pt.heightM != null)
    // Border stones ("B6/XII", "B26") are sometimes tagged as peaks; they are not summits. Names that
    // were only a height ("3115") are empty after cleaning.
    .filter((pt) => pt.name && !/^B\d+(\/[IVXL]+)?$/.test(pt.name))
    // A name with no Latin letters left (Chinese or Devanagari, with no English name) can't be read or searched.
    .filter((pt) => /\p{Script=Latin}/u.test(pt.name))
    // sourceOptions.excludeNodes: OSM node IDs whose names are jokes or vandalism.
    .filter((pt) => !(opts.excludeNodes ?? []).includes(Number(pt.sourceId.slice(3))));
  // sourceOptions.heightFixes: {"<OSM node ID>": metres} where the OSM ele tag is wrong.
  for (const pt of points) {
    const fix = opts.heightFixes?.[pt.sourceId.slice(3)];
    if (fix != null) (pt.heightM = fix), (pt.heightFt = Math.round(fix / 0.3048));
  }

  if (opts.prominence === "dem") {
    // Only peaks that pass the height rule need a prominence; this keeps the DEM area small.
    const minM = cfg.minHeightM ?? (cfg.minHeightFt ? cfg.minHeightFt * 0.3048 : 0);
    const allPeaks = points;
    points = points.filter((pt) => pt.heightM >= minM - 1e-6);
    console.log(`  computing prominence for ${points.length} peaks from the Copernicus DEM...`);
    // Every named OSM peak's surveyed height is burned into the DEM, not just the candidates, so that
    // lower peaks on the way to a key col are not under-read either.
    const prom = await computeProminence(points, { demResolution: opts.demResolution ?? 30, burnIn: allPeaks });
    const bad = points.filter((pt) => prom.get(pt.sourceId)?.badEle);
    if (bad.length) console.log(`  dropped ${bad.length} peaks whose OSM height is far above the terrain (likely typos): ${bad.map((pt) => `${pt.name} ${pt.heightM} m`).slice(0, 5).join(", ")}`);
    points = points.filter((pt) => !prom.get(pt.sourceId)?.badEle);
    for (const pt of points) {
      const r = prom.get(pt.sourceId);
      // An "unreliable" value is no bigger than the DEM's under-reading of the summit (a top right
      // beside a higher one): report it as unknown, so it also fails a prominence rule.
      pt.prominenceM = r?.unreliable ? null : r?.prominenceM ?? null;
      // The highest summit in the area: its key col is outside the DEM box, so its prominence is
      // unknown but certainly large. The builder lets it pass a prominence rule.
      if (r?.unbounded) pt.prominenceUnknownButHigh = true;
    }
    // Unbounded or unreliable DEM values: use Wikidata's prominence (P2660) where it has one.
    // data/links/<ISO>.wikidata-prominence.json is made by scripts/fetch-wikidata-prominence.js.
    const wdFile = p("data/links", `${cfg.iso}.wikidata-prominence.json`);
    if (fs.existsSync(wdFile)) {
      const wd = JSON.parse(fs.readFileSync(wdFile, "utf8"));
      for (const pt of points) if (pt.prominenceM == null && pt.wikidata && wd[pt.wikidata] > 0) pt.prominenceM = wd[pt.wikidata];
    }
    // Several OSM nodes can mark one summit (e.g. "X" and "X (west top)"). Keep one per DEM summit:
    // the highest, then the one with the shortest name.
    const bySummit = new Map();
    for (const pt of points) {
      const s = prom.get(pt.sourceId)?.demSummit;
      if (s == null || !(pt.prominenceM > 0 || pt.prominenceUnknownButHigh)) continue;
      const cur = bySummit.get(s);
      if (!cur || pt.heightM > cur.heightM || (pt.heightM === cur.heightM && pt.name.length < cur.name.length)) bySummit.set(s, pt);
    }
    const before = points.length;
    points = points.filter((pt) => {
      const s = prom.get(pt.sourceId)?.demSummit;
      return s == null || !(pt.prominenceM > 0 || pt.prominenceUnknownButHigh) || bySummit.get(s) === pt;
    });
    if (before !== points.length) console.log(`  dropped ${before - points.length} duplicate OSM nodes on the same summit`);
  }
  return { points, sourceDescription: `OpenStreetMap via Overpass API (ODbL)${opts.prominence === "dem" ? "; prominence from Copernicus DEM" : ""}` };
}
