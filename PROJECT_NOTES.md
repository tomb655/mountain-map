# Project notes and handoff

This file records the original brief, the decisions made, where the project stands, and how to carry on. It is written so you, or a new Claude session, can pick the project up on your own computer. For day-to-day usage, see [README.md](README.md).

---

## 1. Start on your own computer

You need Node.js 20.19+ or 22.12+ (Vite 8 requires it) and git.

```bash
git clone https://github.com/tomb655/mountain-map.git
cd mountain-map
npm install
npm run dev
```

Open http://localhost:5173.

The built data (`public/data/*.json`) and borders (`public/geo/countries.geojson`) are committed, so the site runs straight away. Two files are git-ignored, and you only need them to **rebuild** data:

| File | Needed for | How to get it |
| --- | --- | --- |
| `data/raw/DoBIH_v18_6.mdb` | Rebuilding UK and Irish data (`node scripts/build-country.js GB` / `IE`) and the validator's source cross-check | Download **hillmdb.zip** from https://www.hills-database.co.uk/downloads.html and unzip it into `data/raw/` |
| `data/geo/ne_50m_admin_0_countries.geojson` | Rebuilding borders | `npm run geo:download && npm run geo:prepare` |

Without the `.mdb` file, `node scripts/validate.js` can't run its check against the source dataset. Put the file in `data/raw/` first.

Slovenia needs no manual download. Its build and validation fetch OpenStreetMap peaks (cached in `data/cache/overpass-SI.json`) and Copernicus DEM tiles (cached in `data/cache/dem/`, about 150 MB for Slovenia at 30 m). `data/cache/` is git-ignored, so the first validation run on a new computer downloads them.

---

## 2. The original brief (what was asked for)

A local website: an interactive map of the world's mountains.

- **Stack:** Vite + vanilla TypeScript, Leaflet, Leaflet.markercluster, Natural Earth 1:50m country GeoJSON stored locally, OpenTopoMap tiles with attribution.
- **World view:** countries highlight on hover. Clicking a country with data zooms to fit it. Countries without data are greyed out and show "Coming soon" when clicked.
- **Country view:** each mountain is an inline-SVG triangle in its difficulty colour, slightly bigger on hover. Clustering keeps dense areas readable.
- **Difficulty** (summer conditions), with a one-line reason stored per mountain:
  - green = straightforward hillwalk on a path
  - yellow = rough, steep or pathless ground, or long and remote, with easy hands-on scrambling at most
  - red = serious scrambling, exposure or technical sections
- **Detail panel:** opens when you click an icon. It slides from the right on desktop and from the bottom on mobile, and always shows: *"Route and gear info is AI-drafted and may be wrong. Check a current guidebook, map and mountain forecast before you go."*
- **Controls:** "Back to world" button, mountain-name search, and green/yellow/red checkboxes.
- **Country config** in `data/countries.json`: `{iso, name, minHeightFt, minHeightM, minProminenceM (optional), source, notes}`.
- **UK rule:** 3,000 ft (914.4 m), meaning the Munros plus the Furths of England and Wales (about 300). Subsidiary tops are left out. Only the UK is built for v1, but adding a country should be just a config entry plus running the script.
- **Generic source for future countries:** OpenStreetMap `natural=peak` with an `ele` tag, via Overpass. The README must warn that a height-only rule gives thousands of peaks in the Alps, so those countries need a prominence rule too.
- **UK source:** DoBIH (CC BY). Coordinates and heights come only from the dataset, never invented or adjusted. Output is `public/data/GB.json`.
- **Schema:** `{id, name, heightM, heightFt, prominenceM, lat, lon, region, difficulty, difficultyReason, summary (2–3 sentences), normalRoute{start, parking, distanceKm, ascentM, typicalHours, description}, gear{summer[], winter[]}, bestMonths[], seasonNotes, hazards[], nearestTown, links[Wikipedia, Walkhighlands or equivalent, mountain weather forecast], contentSource "ai-drafted"|"verified", lastUpdated}`.
- **Content:** drafted in batches of about 20, `contentSource: "ai-drafted"`. If a fact is uncertain, the field is left empty rather than guessed.
- **`scripts/validate.js`** checks the schema and flags missing fields, duplicate ids and coordinates outside the country. Run it after each batch.
- **Rule:** *ask before adding any paid service or API key.* None has been added.
- **Done when:** `npm run dev` works, `node scripts/validate.js` passes with zero errors, and clicking the UK zooms in, icons sit in the right places (spot-check Ben Nevis, Snowdon, Scafell Pike), and clicking an icon shows a full panel.

---

## 3. Status

### Session 2 (2026-12-31): Ireland, Slovenia, DEM prominence

Branch `fix/paths-with-spaces` (not yet merged or pushed):

- **Fix:** the scripts failed when the folder name contained a space (`new URL(import.meta.url).pathname` keeps `%20`). They now use `fileURLToPath`.
- **Ireland (IE), 121 mountains, all drafted** (15 green, 106 yellow, 0 red). The rule is Republic of Ireland summits of 600 m+ with 100 m+ prominence, from DoBIH, any class. Hills lying only in the six NI counties are excluded with the new `excludeCounties` option; border summits such as Cuilcagh stay. The links are Hill Bagging and the Met Éireann mountain forecast. Content is in `data/content/IE/batch-01..06.json` with the `ireland` gear preset.
- **DEM prominence:** `scripts/lib/dem.js` and `scripts/lib/prominence.js`. This makes OSM countries with a prominence rule usable (see README, "Prominence from the DEM"). It adds one free dev dependency, `geotiff` (MIT), and no paid service or key.
- **Slovenia (SI), 71 peaks** of 2,000 m+ with 150 m+ DEM prominence (raised from 100 m once burn-in of surveyed heights made more ridge towers count; 100 m gives 131), from OSM. **15 are drafted** (3 red, 6 yellow, 6 green). The other 56 are deliberately left undrafted and show as grey "not rated": they are lesser peaks whose routes and grades I could not state confidently, and hribi.net, the main source, blocks automated access. Links are the OSM node and the ARSO mountain forecast.
- **Switzerland (CH), 37 peaks** of 4,000 m+ with 100 m+ DEM prominence, **all drafted, all red**, with the `highalpine` gear preset, plus MeteoSwiss weather links. The list matches the usual Swiss 4000er peaks; Monte Rosa's Grenzgipfel and Dunantspitze are excluded as unreliable (DEM under-read). Border summits are allowed up to 4 km outside the generalised border (`borderToleranceKm`).
- **Prominence improvements:** surveyed OSM heights are burned into the DEM; summits are handed to the highest nearby named peak; far-apart peaks are computed in separate boxes; values within the DEM's under-reading are flagged as unreliable.
- **Panel:** typical time now reads "6-8 hours (with Ben More)" rather than "6-8 (with Ben More) hours", and day-based values are shown as written.
- **Wikipedia:** a name-and-position fallback in `fetch-wikipedia-links.js` brings the counts to 262/303 UK (was 248), 78/121 IE and 27/71 SI.
- `node scripts/validate.js` → **PASS, 0 errors** for GB, IE and SI. `npm run build` and `tsc` pass. Browser-checked: Ireland zooms and shows 121 markers, Carrauntoohil's panel is complete, and the Triglav icon sits on its summit label.

### v1 (UK)

| Step | Status |
| --- | --- |
| 1. Scaffold, world map, hover, zoom | Done |
| 2. UK pipeline (DoBIH) and icons | Done |
| 3. Detail panel and sample mountains | Done |
| 4. Content for all 303 UK mountains, validated | Done |
| 5. Search, filter, "Coming soon", mobile layout | Done |
| 6. README | Done |

Checks run before handoff:
- `node scripts/validate.js` → **PASS, 0 errors**. The 837 warnings are fields deliberately left empty, mostly route distance and ascent the drafter wasn't sure of. The panel shows them as "Unknown".
- `npm run build` passes, including the TypeScript check.
- Browser checks (headless Chromium):
  - Clicking the UK zooms in and shows 303 markers. Clicking France shows the "Coming soon" popup.
  - Ben Nevis and Scafell Pike icons sit exactly on the OpenTopoMap summit labels. Snowdon is on its summit, with Crib Goch east of it.
  - The panel opens with the disclaimer on desktop (from the right) and on an iPhone 13 (from the bottom).
  - Searching "sgurr alas" finds Sgurr Alasdair, flies to it and opens the panel.
  - The filter shows 303 markers with all ticked, 100 with green off, and 12 with red only.
  - "Back to world" returns to zoom 2.

Difficulty counts: **203 green, 88 yellow, 12 red.**

---

## 4. Decisions made along the way (and why)

- **UK list = DoBIH class M (282 Munros) + class F in England and Wales (21 Furths) = 303.** Munro Tops (MT) are excluded. Irish Furths are excluded because they are not in the UK. See the `GB` entry in `data/countries.json` (`sourceOptions.classes` / `countries`).
- **DoBIH read from the Access `.mdb` file** using the `mdb-reader` npm package. The CSV download was blocked by Cloudflare for automated requests, so the `.mdb` was uploaded by hand. The adapter (`scripts/sources/dobih.js`) reads either `.mdb` or `.csv`.
- **Region** = the DoBIH section name (for example "Fort William to Loch Treig and Loch Leven").
- **Mountain id** = `<ISO>-<sourceId>`, for example `GB-278` = Ben Nevis (DoBIH number 278).
- **"Walkhighlands or equivalent" link = Hill Bagging page** (`https://www.hill-bagging.co.uk/mountaindetails.php?rf=<DoBIH number>`). Walkhighlands blocks automated access, so its page addresses couldn't be checked and were **not guessed**. Adding Walkhighlands links by hand would be a good improvement (see section 7).
- **Wikipedia links** come from Wikidata property P6515 (DoBIH Number), so they are exact matches. 248 of 303 matched; the rest get a Wikipedia search link. The results are stored in `data/links/GB.wikipedia.json`.
- **Weather links:** MWIS and Met Office mountain-forecast areas, mapped from DoBIH sections in `data/links/GB.json` (`weatherBySection`).
- **Protected fields:** `name, heightM, heightFt, prominenceM, lat, lon, region` can never be overridden by content files. The build warns and ignores any attempt, and the validator re-reads the source and requires an exact match.
- **Difficulty is for the normal (easiest) route.** For example, Helvellyn is green (Thirlmere path) and its panel warns about Striding Edge. Scafell is yellow (Green How / Foxes Tarn) with a warning to avoid Broad Stand. An Teallach is yellow for the out-and-back that avoids the pinnacles.
- **Red mountains (12):**
  - Skye Cuillin: Sgurr Alasdair, Sgurr a' Ghreadaidh, Sgurr a' Mhadaidh, Sgurr nan Gillean, Am Basteir, Sgurr Mhic Choinnich, Sgurr Dubh Mor, Inaccessible Pinnacle (Sgurr Dearg).
  - Others: Crib Goch, Tryfan, Sgorr nam Fiannaidh and Meall Dearg (the Aonach Eagach).
- **Uncertain numbers** (distanceKm, ascentM, some parking) were set to `null` / `""` rather than guessed.
- **Map tiles:** OpenTopoMap is free under a fair-use policy, so there is no API key. A busy public deployment would need its own tile server or provider. Ask before choosing a paid one.
- **Known harmless warning:** GB-695 sits 0.00 km outside the generalised Natural Earth coastline (a coastal hill). It is a warning, not an error.

---

## 5. How the code fits together

```
data/countries.json              country rules (GB, IE, SI, CH)
data/raw/                        source downloads (git-ignored)
data/content/GB/_presets.json    shared gear lists: "scotland", "lakes", "wales"
data/content/GB/batch-*.json     content, keyed by id (batch-00-samples … batch-16)
data/links/GB.json               source page template + weather areas by DoBIH section
data/links/GB.wikipedia.json     Wikidata-resolved Wikipedia links
scripts/sources/dobih.js         reads DoBIH .mdb/.csv
scripts/sources/overpass.js      OSM natural=peak via Overpass (caches to data/cache/); optional DEM prominence
scripts/lib/dem.js               Copernicus DEM tiles (AWS Open Data, cached in data/cache/dem/)
scripts/lib/prominence.js        prominence by the union-find watershed method; matches OSM peaks to DEM summits
scripts/build-country.js <ISO>   source → rules → merge content/presets/links → public/data/<ISO>.json
scripts/validate.js [ISO] [--quiet]  schema + source cross-check; exit 1 on any error
scripts/check-batch.sh           build + validate, hiding "is empty" noise (handy after editing content)
scripts/fetch-wikipedia-links.js <ISO>
scripts/prepare-geo.js           Natural Earth → public/geo/countries.geojson
src/main.ts                      map, countries layer, clustering, search, filter, back button
src/panel.ts                     detail panel rendering
src/icons.ts                     SVG triangle icons and colours
src/style.css                    layout, including the mobile layout (≤720 px)
```

Content file format: `_meta` sets defaults (`contentSource`, `lastUpdated`). Each mountain entry may use `gearPreset` (+ `gearExtra`) instead of writing out gear lists.

```json
{
  "_meta": { "contentSource": "ai-drafted", "lastUpdated": "2026-12-31" },
  "GB-278": {
    "difficulty": "green",
    "difficultyReason": "…",
    "summary": "…",
    "normalRoute": { "start": "…", "parking": "…", "distanceKm": 17, "ascentM": 1350, "typicalHours": "7-9", "description": "…" },
    "gearPreset": "scotland",
    "bestMonths": ["Jun", "Jul", "Aug", "Sep"],
    "seasonNotes": "…",
    "hazards": ["…"],
    "nearestTown": "Fort William"
  }
}
```

After editing content: `node scripts/build-country.js GB && node scripts/validate.js GB` (or `bash scripts/check-batch.sh`).

---

## 6. Adding the next country (short version)

Full steps and the Alps warning are in README.md, under "Adding a country".

1. Add an entry to `data/countries.json` with `"source": "overpass"`, a minimum height, and for high mountain countries a `minProminenceM` (100–300 m).
2. Run `node scripts/build-country.js <ISO>`, then `node scripts/validate.js <ISO>`. The Overpass query needs internet access.
3. Optionally run `node scripts/fetch-wikipedia-links.js <ISO>`, add `data/links/<ISO>.json` for weather links, and write content batches in `data/content/<ISO>/`.

A country turns blue on the world map as soon as it has a config entry, so build its data file before committing the entry.

For high mountain countries, use `"sourceOptions": { "prominence": "dem" }` (see the `SI` entry). For a big country (Norway, Austria) consider `demResolution: 90`, since the 30 m grid for Slovenia alone is about 22 million cells.

---

## 7. Ideas / possible next steps

- Hand-check content against guidebooks and switch entries to `"contentSource": "verified"`.
- Draft the remaining 56 Slovenian peaks from a guidebook (e.g. the PZS guides or hribi.net, read by hand). Many are "very difficult" (cabled) routes, so check the grades carefully.
- Northern Ireland: the Mournes and Sperrins have 14 summits of 600 m+ with 100 m+ prominence, but they sit in the UK polygon and the UK rule is 3,000 ft. Decide whether the UK should get a second rule or an "island of Ireland" view.
- Merge `fix/paths-with-spaces` into `main` and push.
- Fill in the `null` distance and ascent figures from reliable sources.
- Add Walkhighlands links by hand: for example an `extraLinks` field per mountain in a content file, which the build already supports.
- Add the next country (see section 6).
- If the site is ever published, sort out a tile provider. Ask first if it is paid.

---

## 8. Telling a new Claude session about this project

Open the cloned folder and say something like:

> "Read PROJECT_NOTES.md and README.md. This is my mountain map project. I want to …"

Keep the rule from the original brief: **ask before adding any paid service or API key.**

## Session: filters, five difficulty levels, Ireland 3,000 ft, Switzerland 2,000 m (31 Dec 2026)

- **Ireland** is now the 13 Irish Furths (3,000 ft+), all drafted. The 600 m content is archived in `data/content-archive/IE-600m/`.
- **Switzerland** is now 2,000 m+ with 100 m prominence: 1,762 peaks, using the 90 m DEM. New Prealps regions (Vaud and Fribourg, Bernese, Central Swiss, Schwyz). `borderToleranceKm` raised to 5 for Piz Chavalatsch, a genuine border summit cut off by the generalised border.
- **Five difficulty levels** replace green/yellow/red: easy (green), moderate (blue), challenging (amber), serious (red), technical (black), on the ski-piste colour scale.
  - Drafted content was migrated: green became moderate, yellow became challenging, red became serious.
  - Exceptions: the 37 Swiss 4000ers, and 7 Skye Cuillin peaks that need a rope (Inaccessible Pinnacle, Sgurr nan Gillean, Am Basteir and others), became technical.
  - Nothing drafted was put into "easy"; that level is for estimated routes on T1 paths and for future content.
- **Gear needed** (`gearNeeded`: helmet, viaFerrata, crampons, rope) is derived at build time by `scripts/lib/gear.js` from the difficulty and the summer gear list.
- **Filters panel** (`src/filters.ts`): difficulty, a 250 m height band built from each country's range, "gear you'll take" (hides peaks needing gear you won't carry), and written vs estimated routes. Choices other than height are saved in localStorage.
- **Route estimator** (`scripts/estimate-routes.js`, `scripts/lib/routing.js`, `scripts/lib/estimates.js`): shortest mapped route from OSM, DEM ascent, Naismith time; it fills empty route fields (marked ≈) and outlines undrafted peaks. Results so far: IE and SI. Swiss and GB runs are blocked because the public Overpass servers mostly refuse requests; the plan is to read Geofabrik extracts locally instead (about 1.8 GB, awaiting the owner's OK).

## Session: Austria, Spain, Andorra, Camptocamp, local OSM (1 Jan 2027)

- **New countries:** Austria (2,278 peaks, 2,000 m+/100 m), Spain (416, 2,500 m+), Andorra (47), France (1,338, 2,500 m+), Italy (2,390, 2,500 m+, border summits within 5 km) and Norway (631, 1,500 m+/150 m).
- **No more Overpass for bulk work.** The public servers refused or timed out most queries, so peaks and route tiles now come from local `.osm.pbf` extracts:
  - `scripts/osm-peaks.py` writes `data/cache/overpass-<ISO>.json`.
  - `scripts/osm-tiles.py` writes `data/cache/routes/<ISO>/`.
  - Both need pyosmium (`pip install osmium`).
  - Geofabrik throttled us badly on 1 Jan, so the openstreetmap.fr mirror is used instead. It has no checksums; a full decode is the integrity check.
- **Camptocamp** (free API, no key): `scripts/fetch-camptocamp.js <ISO>` matches summits by name and distance, and `scripts/lib/camptocamp.js` picks the easiest non-trek, non-traverse route. Its SAC or alpine grade sets the difficulty unless a graded OSM path to the summit is easier. Only facts and links are stored (CC BY-SA).
- **Rules added:**
  - Serious routes above 3,300 m in Alpine countries become Technical (glaciers).
  - Estimates over 20 km each way are dropped.
  - Summit lift stations, military/private lifts, and (in GB/IE) all lifts and tourist railways never count as route starts.
- **Wikidata:** prominence P2660 fills gaps (`scripts/fetch-wikidata-prominence.js`). Wikipedia links fall back to the local language.
- **More rules:**
  - Pyrenean ski chairlifts (ES, AD, FR south of 43.5°N) are not route starts.
  - In Norway, summits up to 3 km off a path get an estimate, and hamlets can name the nearest settlement.
  - A road to the summit gives no estimate.
  - Every peak gets the nearest village to its summit, even without a route.
- **Extract tips:**
  - Italian extracts are per region from openstreetmap.fr. Add `switzerland`, `austria` and `rhone-alpes` with `--border-km 5` so border summits like the Matterhorn are kept.
  - `osm-peaks.py` also keeps `natural=volcano`, for Etna.
- **Drafted write-ups:** 22 Austrian, 10 Spanish, 4 Andorran, 20 French, 19 Italian, 16 Norwegian and 17 more Swiss classics.
- **Site-features agent:** a separate session was set up for front-end features and flow, but it never started (its setup failed). Restart it from the sidebar if wanted.
- **PR:** tomb655/mountain-map#3 (not merged).

## Session: 25 more countries, Europe to the Himalaya (1 Jan 2027, continued)

- **New countries:**
  - Alps and Carpathians: Germany, Liechtenstein, Slovakia, Poland, Czechia, Romania, Ukraine.
  - Balkans: Bulgaria, Greece, Montenegro, Albania, North Macedonia, Kosovo, Bosnia and Herzegovina, Serbia, Croatia.
  - North and west: Sweden, Iceland, Portugal (with the Azores and Madeira).
  - Caucasus and beyond: Georgia, Armenia, Azerbaijan, the Russian Caucasus (only), Turkey, Morocco, Nepal.
  - Thresholds and regions for each are in `data/countries.json`.
- **Border test:**
  - `osm-peaks.py --side LAT,LON` keeps peaks inside the country by counting crossings of the country's own OSM boundary relation.
  - Pick a reference town well inside the country (its capital, or a mountain town).
  - Counting every national border was wrong wherever a line passed through a third country.
- **Names** (`scripts/sources/overpass.js`, `scripts/lib/translit.js`):
  - Transliterated to Latin script: Bulgarian, Serbian, Macedonian, Ukrainian, Russian, Greek, Georgian and Armenian (set `sourceOptions.transliterate`).
  - Removed: height suffixes ("2464m", "4020metr"), border-stone codes, duplicated bilingual halves, OSM multi-values and Unicode Roman numerals.
  - Peaks whose name has no Latin letters are dropped.
  - `nameFromWikipedia` restores dropped generic words, as in Portugal's "Pico Ruivo".
- **Nearest village:** `scripts/osm-places.py <ISO> extracts...` lists every settlement, so remote summits (Sarek, Norway, Iceland) still get one.
- **High-altitude rules:**
  - The glacier line is set per country: 3,300 m in the Alps, 3,600 m in the Caucasus, 4,500 m in Turkey, 5,500 m in Nepal.
  - Above 6,000 m, seasons are spring and autumn and hazards are altitude and permits.
  - Above 7,000 m, every peak is Technical.
  - Camptocamp hiking routes are ignored above 6,000 m, because they are treks.
  - DoBIH `sourceOptions.extra` adds hills by another rule with its own height minimum: the UK uses it for England's Hewitts of 800 m+ (the site's rule label still says 3,000 ft).
  - `sourceOptions.heightFixes` ({"<OSM node ID>": metres}) corrects a wrong OSM `ele` tag, such as Huascarán Norte's.
  - Above 5,000 m an easy or moderate route is raised to challenging, because of the altitude (Andes mining tracks and observatory roads).
- **Front end:** entering a country now zooms to its peaks, not its whole outline. Russia's data is the Caucasus only.
- **Pipeline per country:**
  1. Download: `fetch-extracts.sh` (Geofabrik) or `fetch-osmfr.sh` (openstreetmap.fr).
  2. Run `osm-peaks.py` with `--side`, then build.
  3-5. Run `OSM_PY=<python with pyosmium> scripts/country-pipeline.sh <ISO> <extract.osm.pbf>`: it runs `osm-places.py`, `osm-tiles.py`, `estimate-routes.js`, the Wikipedia, Wikidata prominence, Camptocamp and Commons photo fetches, then rebuilds and validates.
  6. Run `node scripts/build-index.js` to refresh `public/data/index.json` and the compact `index.v2.json` (`{v:2, cols, regions, rows}`, region as an index into `regions`) (site-wide search, with `photo {url, thumb}` where a peak has one) and each country's `peakCount`.
  7. Run `node scripts/split-country.js` for countries marked `"split": true` (11 countries): it writes `<ISO>.lite.json` (including `normalRoute.typicalHours`, `ascentM` and `distanceKm` for the filters, and `photo {url, thumb}` for list thumbnails) and `<ISO>.details-<n>.json` for faster first loads.
  8. Run `npm test` on the result.
  - **Owner checks:** `node scripts/import-checks.js mountain-map-checks-*.json` imports the review-mode notes file. It keeps each peak's latest verdict in `data/checks.json`, sets `checkedOn` (YYYY-MM-DD) on "looks-right" peaks in the full record, details chunks and lite row (build-country.js re-applies it on rebuilds), and lists "needs-fixing" peaks with their notes as fix requests.
- **Still to do:**
  - Tanzania was downloading when this was written.
  - Candidate next countries: Kenya, Iran, Kyrgyzstan, Pakistan, India, the Andes, North America. Each needs a config and presets.

## Peak record fields added for the front end (1 Jan 2027)

- **`route.line`**: the estimated shortest route, start to summit, as `[[lat, lon, eleM], ...]`.
  - Simplified to about 10 m (Douglas-Peucker), with 5-decimal coordinates and whole metres.
  - Elevations come from the Copernicus DEM; the last point is the summit at its surveyed height.
  - Written by `estimate-routes.js` into `data/routes/<ISO>.json` (`line`), and copied into the peak record when the estimate is used.
  - Only present when the estimate is used (status ok, under 20 km each way). It is in the full record, not in `<ISO>.lite.json`.
- **`links[].kind`**: one of `guidebook | hut | webcam | forecast | wiki | other`.
  - Set by `linkKind()` in `build-country.js`, from the label and URL.
  - A content file can set `kind` itself on an `extraLinks` entry.
- **`photo`**: `{url, thumb, author, license, page}`, one Wikimedia Commons photo per peak.
  - The photo is the Wikidata image (P18) of the peak's item, found from the OSM `wikidata` tag or the peak's Wikipedia article.
  - `url` and `thumb` (500 px wide, a standard Commons thumbnail size; 640 px is refused) are upload.wikimedia.org links, and `page` is the Commons file page.
  - Public domain, CC0, CC BY and CC BY-SA photos are kept (the user allowed BY-SA on 1 Jan 2027); ND, NC, GFDL-only and Free Art licences are skipped. `license` is the exact Commons licence name, such as "CC BY-SA 4.0".
  - Fetched by `scripts/fetch-commons-photos.js <ISO>` into `data/links/<ISO>.photos.json`.
