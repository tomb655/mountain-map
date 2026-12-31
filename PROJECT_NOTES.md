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

The built data (`public/data/GB.json`) and borders (`public/geo/countries.geojson`) are committed, so the site runs straight away. Two files are git-ignored, and you only need them to **rebuild** data:

| File | Needed for | How to get it |
| --- | --- | --- |
| `data/raw/DoBIH_v18_6.mdb` | Rebuilding UK data (`node scripts/build-country.js GB`) and the validator's source cross-check | Download **hillmdb.zip** from https://www.hills-database.co.uk/downloads.html and unzip it into `data/raw/` |
| `data/geo/ne_50m_admin_0_countries.geojson` | Rebuilding borders | `npm run geo:download && npm run geo:prepare` |

Without the `.mdb` file, `node scripts/validate.js` can't run its check against the source dataset. Put the file in `data/raw/` first.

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

## 3. Status: v1 (UK) is complete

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
data/countries.json              country rules (only GB for now)
data/raw/                        source downloads (git-ignored)
data/content/GB/_presets.json    shared gear lists: "scotland", "lakes", "wales"
data/content/GB/batch-*.json     content, keyed by id (batch-00-samples … batch-16)
data/links/GB.json               source page template + weather areas by DoBIH section
data/links/GB.wikipedia.json     Wikidata-resolved Wikipedia links
scripts/sources/dobih.js         reads DoBIH .mdb/.csv
scripts/sources/overpass.js      OSM natural=peak via Overpass (for future countries; caches to data/cache/)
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

Ireland would be a natural next country: DoBIH already covers it (country code `I`), so it could reuse the `dobih` adapter instead of OSM.

---

## 7. Ideas / possible next steps

- Hand-check content against guidebooks and switch entries to `"contentSource": "verified"`.
- Fill in the `null` distance and ascent figures from reliable sources.
- Add Walkhighlands links by hand: for example an `extraLinks` field per mountain in a content file, which the build already supports.
- Add the next country (see section 6).
- If the site is ever published, sort out a tile provider. Ask first if it is paid.

---

## 8. Telling a new Claude session about this project

Open the cloned folder and say something like:

> "Read PROJECT_NOTES.md and README.md. This is my mountain map project. I want to …"

Keep the rule from the original brief: **ask before adding any paid service or API key.**
