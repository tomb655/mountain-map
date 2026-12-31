# Mountain Map

An interactive map of the world's mountains. Open the site, pick a country, and every qualifying summit appears as a peak icon coloured by summer difficulty. Click an icon for the normal route, gear, best months, hazards and links.

Four countries are covered so far:

| Country | Rule | Mountains | Source | Content |
| --- | --- | --- | --- | --- |
| United Kingdom | 3,000 ft (914.4 m): the 282 Munros plus the 21 Furths in England and Wales | 303 | DoBIH | All drafted |
| Ireland | Republic of Ireland summits of 600 m+ with 100 m+ prominence | 121 | DoBIH | All drafted |
| Slovenia | Named peaks of 2,000 m+ with 150 m+ prominence | 71 | OpenStreetMap, prominence from the Copernicus DEM | 15 well-known peaks drafted; the rest show "not rated" |
| Switzerland | Named peaks of 4,000 m+ with 100 m+ prominence (border summits such as Monte Rosa and the Matterhorn included) | 37 | OpenStreetMap, prominence from the Copernicus DEM | All drafted (all red: glacier or alpine climbs) |

Other countries are greyed out and show "Coming soon" until they are added.

> Route and gear info is AI-drafted and may be wrong. Check a current guidebook, map and mountain forecast before you go.

## Run it

You need Node.js 20.19+ or 22.12+ (required by Vite 8).

```bash
npm install
npm run dev
```

Then open http://localhost:5173. The built data (`public/data/*.json`) and country borders (`public/geo/countries.geojson`) are committed, so the site runs without the raw source files.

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
scripts/lib/dem.js           downloads and mosaics Copernicus DEM tiles (cached in data/cache/dem/)
scripts/lib/prominence.js    computes topographic prominence from the DEM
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

### Rebuilding the UK and Irish data

1. Download **hillmdb.zip** (Access database) or **hillcsv.zip** (CSV) from https://www.hills-database.co.uk/downloads.html. Unzip it into `data/raw/`, so you get for example `data/raw/DoBIH_v18_6.mdb`. The newest `DoBIH*.mdb` or `DoBIH*.csv` there is used.
2. Build and validate:

   ```bash
   node scripts/build-country.js GB
   node scripts/build-country.js IE
   node scripts/validate.js
   ```

   Ireland uses `sourceOptions.excludeCounties` to leave out hills that lie only in the six Northern Ireland counties. That needs the `.mdb` file, because the CSV has no county links.

3. Optional: refresh the Wikipedia links (needs network access to query.wikidata.org):

   ```bash
   node scripts/fetch-wikipedia-links.js GB
   ```

   Summits are matched first on Wikidata's DoBIH number (P6515). Any left over are matched to a Wikidata mountain or hill with an English article that is within 1 km **and** has a matching name. Both must hold, so a nearby but different hill is not linked. Pass `--no-nearby` to skip this second step.

4. Optional: rebuild the country borders:

   ```bash
   npm run geo:download && npm run geo:prepare
   ```

## Adding a country

1. **Add a config entry** to `data/countries.json`:

   ```json
   {
     "iso": "AT",
     "name": "Austria",
     "minHeightFt": null,
     "minHeightM": 3000,
     "minProminenceM": 300,
     "source": "overpass",
     "sourceOptions": { "prominence": "dem", "nameTags": ["name:de", "name"] },
     "notes": "Named OpenStreetMap peaks of 3,000 m or more with 300 m DEM prominence.",
     "attribution": "© OpenStreetMap contributors (ODbL); prominence from Copernicus DEM GLO-30"
   }
   ```

   - `iso` must match the ISO 3166-1 alpha-2 code used in the Natural Earth borders.
   - Give either `minHeightM` or `minHeightFt`. `minProminenceM` is optional.
   - `source` is the adapter name in `scripts/sources/index.js`. Use `overpass` (OpenStreetMap) unless you write an adapter for a curated list, as `dobih` is for the UK and Ireland.
   - Overpass `sourceOptions` (all optional): `prominence: "dem"` computes prominence from the Copernicus DEM (see below), `demResolution` is `30` (default) or `90`, `nameTags` sets which OSM name tags to try in order (default `name:en`, then `name`), and `regions` is an ordered list of `{name, minLat, maxLat, minLon, maxLon}` boxes; the first match sets each peak's region. See the `SI` entry for an example.

2. **Build and validate:**

   ```bash
   node scripts/build-country.js AT
   node scripts/validate.js AT
   ```

   The Overpass adapter downloads every `natural=peak` node with a name and an `ele` tag inside the country and caches the response in `data/cache/`. Pass `--refresh` to download again. A country turns blue (clickable) on the world map as soon as it has a config entry, so build its `public/data/<ISO>.json` before you commit the entry.

3. **Optional extras:**
   - `node scripts/fetch-wikipedia-links.js AT` resolves Wikipedia links through the peaks' OSM `wikidata` tags, then by name and position.
   - `data/links/AT.json` can set a source page template and mountain weather areas. In a template, `{sourceId}` is the source id and `{osmNodeId}` is an OSM id without its `osm` prefix (e.g. `https://www.openstreetmap.org/node/{osmNodeId}`). Without a weather area, each mountain gets a mountain-forecast.com search link.
   - Descriptive content goes in `data/content/AT/batch-01.json` and so on, keyed by mountain id (for example `"AT-osm123456"`). Copy the shape of a UK batch file; `_meta` sets `contentSource` and `lastUpdated` for the whole file. Run the validator after each batch.

> **Warning: height-only rules do not work in high mountain countries.** A height-only rule on OpenStreetMap peaks returns *thousands* of summits in the Alps, Norway or the Pyrenees: every rock tower, sub-summit and shoulder with a name and a height. Switzerland, Austria, Italy and France each have well over a thousand named OSM peaks above 3,000 m. Those countries need `minProminenceM` as well, typically 100–300 m. OSM `prominence` tags are sparse (only 28 of Slovenia's 424 named peaks over 2,000 m have one), so set `"prominence": "dem"` to compute it for every peak. Without that, any peak with no tag is **dropped**. The build prints a warning when an Overpass country produces more than 2,000 peaks.

### Prominence from the DEM

With `"prominence": "dem"`, the Overpass adapter downloads 1°×1° tiles of the free [Copernicus DEM](https://registry.opendata.aws/copernicus-dem/) from AWS Open Data (no account or key) and caches them in `data/cache/dem/`. It then works out every summit's prominence with the standard watershed (union-find) method:

- The DEM is a surface model that badly under-reads sharp summits: Finsteraarhorn reads about 4,090 m against a surveyed 4,274 m. So the surveyed `ele` of every named OSM peak is burned into the grid first. Summit heights come from the survey and col heights from the DEM.
- DEM summits are handed out most prominent first, each to the highest named peak within 400 m that has none yet. A peak left with no summit is a shoulder or duplicate, and its prominence is 0. Duplicate OSM nodes on one summit are then dropped.
- A top right beside a higher one can get a "prominence" that is really just the DEM's under-reading. Values that do not exceed that under-reading by 30 m are treated as unknown, which fails a prominence rule. This drops Monte Rosa's Grenzgipfel and Dunantspitze, for example.
- Peaks far apart (the Valais and the Bernina) are computed in separate DEM boxes.
- The highest summit in the area has no key col inside the downloaded box, so its prominence is shown as unknown. It still passes the rule.
- The values are approximate, typically within a few tens of metres: for example 1,658 m for Grintovec, against a published 1,706 m. Peaks near the edge of the box whose key col lies outside it can be overestimated.
- A 30 m DEM for Slovenia or the Valais (about 22–24 million cells) takes about 30 seconds and up to 1.2 GB of memory. Use `demResolution: 90` for large countries.
- Countries whose summits sit on the border can set `borderToleranceKm` (default 1.5) in `data/countries.json`. Natural Earth borders are generalised, and Monte Rosa's summits fall up to 3.4 km outside them.

### Writing a source adapter

An adapter in `scripts/sources/` exports `fetchPoints(cfg)` and returns an array of objects of the form `{sourceId, name, heightM, heightFt, prominenceM, lat, lon, region}`. Register it in `scripts/sources/index.js`. The builder applies the height and prominence rules, and the validator re-reads the adapter to check that built coordinates and heights still match the source exactly.

## Data sources and licences

| Data | Source | Licence |
| --- | --- | --- |
| UK and Irish hills (names, heights, prominence, coordinates, regions) | [Database of British and Irish Hills](https://www.hills-database.co.uk/) v18.6 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Peaks for other countries (Slovenia, Switzerland) | [OpenStreetMap](https://www.openstreetmap.org/) via the [Overpass API](https://overpass-api.de/) | [ODbL](https://opendatacommons.org/licenses/odbl/) |
| Prominence for OSM countries | [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/) © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA | Free, with attribution |
| Map tiles | [OpenTopoMap](https://opentopomap.org/) (OSM data, SRTM elevation) | Map style [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/); data ODbL |
| Country borders | [Natural Earth](https://www.naturalearthdata.com/) 1:50m Admin 0 | Public domain |
| Wikipedia links | [Wikidata](https://www.wikidata.org/) (DoBIH number P6515, or name and position) | CC0 |
| Weather links | [MWIS](https://www.mwis.org.uk/), [Met Office mountain forecasts](https://www.metoffice.gov.uk/weather/specialist-forecasts/mountain), [Met Éireann mountain forecast](https://www.met.ie/forecasts/mountains-forecast), [ARSO mountain forecast](https://meteo.arso.gov.si/uploads/probase/www/sproduct/gore/sl/), [MeteoSwiss](https://www.meteoswiss.admin.ch/weather.html) | Links only; no data is copied |
| Descriptive content | AI-drafted for this project (`contentSource: "ai-drafted"`) | Unverified; check before use |

Attribution for OpenStreetMap, OpenTopoMap, Natural Earth and DoBIH appears in the map's attribution bar.

**Map tiles:** OpenTopoMap is a free community service with a [fair-use policy](https://opentopomap.org/about). It is fine for personal and local use; heavy or public deployments should use their own tile server or a provider. No paid service or API key is used anywhere in this project.

### Notes on links

- The "equivalent of Walkhighlands" link for UK and Irish hills is the mountain's page on Hill Bagging, the DoBIH's own site. Walkhighlands (and the Slovenian site hribi.net) block automated access, so their page addresses could not be checked and were not guessed. Slovenian peaks link to their OpenStreetMap node instead.
- Wikipedia articles: 262 of 303 UK mountains, 78 of 121 Irish, 27 of 71 Slovenian and 36 of 37 Swiss. The rest get a Wikipedia search link.

## Marking content as verified

When someone has checked a mountain's route against a current guidebook, change its `contentSource` to `"verified"` and update `lastUpdated` in its content file, either per mountain or in the batch's `_meta`. Then rebuild. The panel badge changes from "AI-drafted" to "Verified".
