# Mountain Map

An interactive map of the world's mountains. Open the site, pick a country, and every qualifying summit appears as a peak icon coloured by summer difficulty. Click an icon for the normal route, gear, best months, hazards and links.

Version 1 covers the **United Kingdom**: all 303 mountains of 3,000 ft (914.4 m) or more. That is the 282 Munros plus the 21 Furths in England and Wales. Other countries are greyed out and show "Coming soon" until they are added.

> Route and gear info is AI-drafted and may be wrong. Check a current guidebook, map and mountain forecast before you go.

## Run it

You need Node.js 20.19+ or 22.12+ (required by Vite 8).

```bash
npm install
npm run dev
```

Then open http://localhost:5173. The built data (`public/data/GB.json`) and country borders (`public/geo/countries.geojson`) are committed, so the site runs without the raw source files.

Other commands:

| Command | What it does |
| --- | --- |
| `npm run build` | Type-check and build a static site into `dist/` |
| `npm run preview` | Serve the built site |
| `node scripts/validate.js` | Validate every built country file (exit code 1 on any error) |
| `node scripts/validate.js GB --quiet` | Validate one country, errors only |

## Using the map

- **World view:** countries with data are blue and highlight on hover. Click one to zoom to it. Grey countries show "Coming soon".
- **Country view:** each mountain is a triangle in its difficulty colour. Dense areas are clustered; zoom in or click a cluster to split it.
- **Difficulty** (summer conditions, normal route), with a one-line reason stored for every mountain:
  - **Green:** straightforward hillwalk on a path.
  - **Yellow:** rough, steep or pathless ground, or long and remote; easy hands-on scrambling at most.
  - **Red:** serious scrambling, exposure or technical sections.
- **Controls:** "Back to world", a mountain-name search box (accents ignored; use the arrow keys and Enter), and green/yellow/red checkboxes.
- **Detail panel:** slides in from the right on desktop and up from the bottom on phones. Escape or × closes it.

## Project layout

```
data/countries.json          country rules (one entry per country)
data/raw/                    source files you download (git-ignored)
data/content/<ISO>/          descriptive content, in batch-*.json files
data/content/<ISO>/_presets.json  shared gear lists
data/links/<ISO>.json        per-country link config (source page, weather areas)
data/links/<ISO>.wikipedia.json   Wikipedia links resolved from Wikidata
scripts/build-country.js     builds public/data/<ISO>.json
scripts/validate.js          schema and data checks
scripts/sources/             source adapters (dobih, overpass)
scripts/fetch-wikipedia-links.js
scripts/prepare-geo.js       simplifies Natural Earth borders
public/data/<ISO>.json       built mountain data served to the site
src/                         the site (Vite + TypeScript + Leaflet)
```

### Mountain schema

Each entry in `public/data/<ISO>.json` has:

`id, name, heightM, heightFt, prominenceM, lat, lon, region, difficulty, difficultyReason, summary, normalRoute{start, parking, distanceKm, ascentM, typicalHours, description}, gear{summer[], winter[]}, bestMonths[], seasonNotes, hazards[], nearestTown, links[], contentSource ("ai-drafted" | "verified"), lastUpdated`

- **From the source dataset only:** `name, heightM, heightFt, prominenceM, lat, lon, region`. Coordinates and heights are never typed by hand. The build ignores content files that try to override them, and the validator checks them against the source again.
- **From content files:** everything descriptive. If a fact was uncertain, the field is left empty (`null` or `""`) rather than guessed. The panel shows "Unknown" for empty fields.
- **Generated:** `links`: Wikipedia (from Wikidata), the source dataset's own page, and mountain weather forecasts for the area.

### Rebuilding the UK data

1. Download **hillmdb.zip** (Access database) or **hillcsv.zip** (CSV) from https://www.hills-database.co.uk/downloads.html. Unzip it into `data/raw/`, so you get for example `data/raw/DoBIH_v18_6.mdb`. The newest `DoBIH*.mdb` or `DoBIH*.csv` there is used.
2. Build and validate:

   ```bash
   node scripts/build-country.js GB
   node scripts/validate.js GB
   ```

3. Optional: refresh the Wikipedia links (needs network access to query.wikidata.org):

   ```bash
   node scripts/fetch-wikipedia-links.js GB
   ```

4. Optional: rebuild the country borders:

   ```bash
   npm run geo:download && npm run geo:prepare
   ```

## Adding a country

1. **Add a config entry** to `data/countries.json`:

   ```json
   {
     "iso": "IE",
     "name": "Ireland",
     "minHeightFt": null,
     "minHeightM": 900,
     "minProminenceM": 100,
     "source": "overpass",
     "notes": "Summits of 900 m or more with 100 m prominence, from OpenStreetMap.",
     "attribution": "© OpenStreetMap contributors (ODbL)"
   }
   ```

   - `iso` must match the ISO 3166-1 alpha-2 code used in the Natural Earth borders.
   - Give either `minHeightM` or `minHeightFt`. `minProminenceM` is optional.
   - `source` is the adapter name in `scripts/sources/index.js`. Use `overpass` (OpenStreetMap) unless you write an adapter for a curated list, as `dobih` is for the UK.

2. **Build and validate:**

   ```bash
   node scripts/build-country.js IE
   node scripts/validate.js IE
   ```

   The Overpass adapter downloads every `natural=peak` node with a name and an `ele` tag inside the country and caches the response in `data/cache/`. Pass `--refresh` to download again. A country turns blue (clickable) on the world map as soon as it has a config entry, so build its `public/data/<ISO>.json` before you commit the entry.

3. **Optional extras:**
   - `node scripts/fetch-wikipedia-links.js IE` resolves Wikipedia links through the peaks' OSM `wikidata` tags.
   - `data/links/IE.json` can set a source page template and mountain weather areas. Without it, each mountain gets a mountain-forecast.com search link.
   - Descriptive content goes in `data/content/IE/batch-01.json` and so on, keyed by mountain id (for example `"IE-123456"`). Copy the shape of a UK batch file; `_meta` sets `contentSource` and `lastUpdated` for the whole file. Run the validator after each batch.

> **Warning: height-only rules do not work in high mountain countries.** A height-only rule on OpenStreetMap peaks returns *thousands* of summits in the Alps, Norway or the Pyrenees: every rock tower, sub-summit and shoulder with a name and a height. Switzerland, Austria, Italy and France each have well over a thousand named OSM peaks above 3,000 m. Those countries need `minProminenceM` as well, typically 100–300 m. OSM `prominence` tags are sparse, so with a prominence rule, any peak without a tag is **dropped**. Check the result and consider a curated list as a dedicated source adapter. The build prints a warning when an Overpass country produces more than 2,000 peaks.

### Writing a source adapter

An adapter in `scripts/sources/` exports `fetchPoints(cfg)` and returns an array of objects of the form `{sourceId, name, heightM, heightFt, prominenceM, lat, lon, region}`. Register it in `scripts/sources/index.js`. The builder applies the height and prominence rules, and the validator re-reads the adapter to check that built coordinates and heights still match the source exactly.

## Data sources and licences

| Data | Source | Licence |
| --- | --- | --- |
| UK hills (names, heights, prominence, coordinates, regions) | [Database of British and Irish Hills](https://www.hills-database.co.uk/) v18.6 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Peaks for other countries (future) | [OpenStreetMap](https://www.openstreetmap.org/) via the [Overpass API](https://overpass-api.de/) | [ODbL](https://opendatacommons.org/licenses/odbl/) |
| Map tiles | [OpenTopoMap](https://opentopomap.org/) (OSM data, SRTM elevation) | Map style [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/); data ODbL |
| Country borders | [Natural Earth](https://www.naturalearthdata.com/) 1:50m Admin 0 | Public domain |
| Wikipedia links | [Wikidata](https://www.wikidata.org/) (DoBIH number, P6515) | CC0 |
| Weather links | [MWIS](https://www.mwis.org.uk/) and [Met Office mountain forecasts](https://www.metoffice.gov.uk/weather/specialist-forecasts/mountain) | Links only; no data is copied |
| Descriptive content | AI-drafted for this project (`contentSource: "ai-drafted"`) | Unverified; check before use |

Attribution for OpenStreetMap, OpenTopoMap, Natural Earth and DoBIH appears in the map's attribution bar.

**Map tiles:** OpenTopoMap is a free community service with a [fair-use policy](https://opentopomap.org/about). It is fine for personal and local use; heavy or public deployments should use their own tile server or a provider. No paid service or API key is used anywhere in this project.

### Notes on links

- The "equivalent of Walkhighlands" link for UK hills is the mountain's page on Hill Bagging, the DoBIH's own site. Walkhighlands blocks automated access, so its page addresses could not be checked and were not guessed.
- 248 of the 303 UK mountains have an exact Wikipedia article through Wikidata. The rest get a Wikipedia search link.

## Marking content as verified

When someone has checked a mountain's route against a current guidebook, change its `contentSource` to `"verified"` and update `lastUpdated` in its content file, either per mountain or in the batch's `_meta`. Then rebuild. The panel badge changes from "AI-drafted" to "Verified".
