# Front-end plan

A prioritised plan for the Mountain Map web app's front end: features, site flow and fixes. It comes from reading `src/` and using the app in the browser, on desktop and at phone width, with the four countries built so far (GB, IE, SI, CH).

The UI stays country-agnostic. Everything reads `data/countries.json` and `public/data/<ISO>.json`, so new countries work without any front-end change.

## What I found using the app

- **The world view gives no help finding countries.** The four countries with data are small blue shapes on a world map, and Ireland and Slovenia are only a few pixels wide at zoom 2. Nothing lists which countries are available or how many peaks each has. "Coming soon" appears on every other country with no indication of what is coming.
- **Nothing can be shared or bookmarked.** The URL never changes. Refreshing the page loses the country, the open peak and the height band. The browser's Back button leaves the site.
- **Switzerland has 1,762 markers, and the only way to browse them is the map.** There is no list, no sort by height and no way to see "the highest 20 moderate peaks". Search finds names you already know.
- **Clusters hide difficulty.** Every cluster is the same blue, so at country zoom you can't tell where the easy peaks are.
- **The status line just gives a total.** Once filters are on, it doesn't say how many are shown or by difficulty, and there is no "zoom to what I filtered".
- **Panel:** the Wikipedia and forecast links sit at the bottom under Links, below gear and hazards. The coordinates are plain text. Nothing opens the summit in a map app. Units are always "m / ft". There's no next or previous peak, and no way to mark a peak as climbed.
- **Mobile:** the bottom sheet is a fixed 72 vh with a drag handle that doesn't drag. The filter form is long. The Escape key is the only keyboard shortcut.
- **Accessibility:** opening the panel doesn't move focus into it, and closing it doesn't return focus. Markers are only reachable by mouse, though Leaflet markers with `title` are focusable, so this is partly there already. The search list has `role=listbox`, but the input doesn't set `aria-activedescendant`.

## Priorities

Ranked by value to someone planning a day out, against the effort.

### P1: build now

1. **Shareable URLs and history.** The hash holds the state: `#/CH`, `#/CH/CH-osm414760065`, with filters as a query string, e.g. `#/CH?d=easy,moderate&min=2500`. Back and Forward move between world, country and peak. Opening a link restores the view. A "Copy link" button in the panel.
2. **Peak list view.** A side list of the current country's peaks that respects the filters. Sort by height, name, prominence or difficulty, with a text filter. Clicking a row flies to the peak and opens the panel. It stays in step with the filters and the map.
3. **Counts in the status line and "Zoom to results".** "Showing 312 of 1,762" plus a small count per difficulty colour, and a button that fits the map to the filtered peaks. Clusters tinted by the hardest or the most common difficulty inside them, so the map shows where the easy ground is.
4. **Panel improvements.**
   - Quick-action row at the top: Wikipedia, mountain forecast, open in OpenStreetMap or Google Maps, copy coordinates, copy link.
   - m/ft and km/mi units toggle, remembered.
   - Previous and next peak, following the list's current sort and filters, also on the ← and → keys.
   - Focus moves into the panel on open and returns on close.
5. **Climbed list.** Tick a peak as climbed, optionally with a date. Stored in localStorage. Progress per country ("42 of 303 Munros climbed"), a filter for climbed or not climbed, climbed peaks drawn with a tick, and export to CSV or JSON plus an import.
6. **World view country list.** A small card listing the countries with data: name, peak count, the rule (e.g. "2,000 m+, 100 m prominence") and a button to open it. It also says plainly what "coming soon" means: no data for that country yet.

### P2: next

7. **Mobile bottom sheet.** Drag between peek, half and full heights. The list view as a sheet tab. The filter form full screen with a sticky "Show N peaks" button. Touch targets of at least 44 px.
8. **Keyboard and screen reader.** Arrow keys move between peaks in the list. Markers are reachable with Tab when zoomed in. `aria-activedescendant` on search, visible focus rings everywhere, a contrast check on the pale "estimated" icons.
9. **Search improvements.** Show the country in results, match regions ("Bernese Alps"), and give the Enter key a useful default.
10. **Performance.** `chunkedLoading` on the cluster group. Only rebuild markers when the filter result actually changes. Cache the normalised names used for search. 1,762 markers is fine today, but a larger country (Italy, France, Austria) could reach 5,000 or more.

### P3: later or needs data

11. Elevation profile or route line for the normal route (needs route geometry, see below).
12. Photos per peak (needs an image field and licensing).
13. A per-month "in season now" filter, using `bestMonths`.
14. Offline / PWA so the chosen country's data works without signal.
15. Print-friendly peak sheet.

## Data fields the front end could use

The front end works without all of these and hides the feature when a field is missing. For the data session:

| Field | Where | Used for |
| --- | --- | --- |
| `wikipediaUrl` (or a `kind` on each link: `"wikipedia" \| "forecast" \| "guide" \| "osm"`) | per mountain | Quick-action buttons. For now the front end matches the link labels ("Wikipedia", "Mountain forecast…", "OpenStreetMap peak"), which is fragile. |
| `groupName` / `listName` e.g. "Munros", "4000ers" | `countries.json` | Progress wording ("42 of 282 Munros") |
| `peakCount`, `bounds` | `countries.json` | World-view list without loading every country file |
| `trailhead: { lat, lon }` | `normalRoute` | "Directions to the start" link |
| `routeGeometry` (encoded polyline) | `normalRoute` | Route line and elevation profile (P3) |
| `image: { url, credit, licence }` | per mountain | Photo in the panel (P3) |

## Progress

First batch ([PR #4](https://github.com/tomb655/mountain-map/pull/4), merged):

- [x] Shareable URLs and history (`src/router.ts`; `toParams`/`fromParams` in `filters.ts`)
- [x] Peak list view (`src/list.ts`)
- [x] Status counts, zoom to results, clusters ringed by difficulty mix; fits and flights allow for the list and panel
- [x] Panel improvements: quick actions, m/ft toggle (`src/units.ts`), previous/next with ← →, focus in and back out
- [x] Climbed list with progress, filter, CSV/JSON export and import (`src/climbed.ts`)
- [x] World view country list
- [x] Accessibility, part 1: search combobox ARIA, inert closed panel, Escape closes filters, focus rings, reduced motion

Second batch, after an accessibility (WCAG 2.1 AA) and responsive audit with 42 countries loaded (branch `claude/a11y-review`):

- [x] Toolbar before the map in the page, so Tab reaches the controls first; skip link, `h1`, `header`, `main`
- [x] Difficulty in words in list rows and search results; hidden labels on the status counts; key visible on phones
- [x] Markers announced with name, height, difficulty and climbed state; map label follows the view
- [x] Swatches drawn as outlined SVG triangles (amber and grey now meet 3:1); estimated markers at 70% fill
- [x] Quiet announcer instead of a live status line; 44 px touch targets on coarse pointers
- [x] Tablets (721–1,100 px): one side panel at a time; panel 380 px
- [x] Search no longer downloads every country (was 36 MB); uses `data/index.json` if present
- [x] World card grouped by continent (`src/continents.ts`, or a config's `area`), with a filter and Hide
- [x] Filters: time there and back ("Your day") and "Good in" month
- [x] Nearby peaks in the panel; list sort by distance from you (browser location, asked on demand, never stored)
- [x] Phone bottom sheets drag between heights, or down to close (`src/sheet.ts`)

Third batch (branch `claude/next-round`):

- [x] Filter changes only add and remove the difference in markers (Italy: 20-60 ms); loading progress for big countries
- [x] Phones: full-screen filters with a live "Show N peaks" button
- [x] Markers carry 1-5 dots for difficulty, not colour alone; the key uses the same drawing
- [x] Summit forecast in the panel (Open-Meteo, free, no key; `src/forecast.ts`)
- [x] `npm test`: Node's built-in runner, no new packages (`tests/`); includes a data-contract check of `public/data`
- [x] The peak list is one Tab stop with arrow-key movement (it was one stop per peak)
- [x] World view fits the countries with data, beside the card

Fourth batch (branch `claude/round-four`):

- [x] CI (`.github/workflows/ci.yml`): build, unit and data-contract tests, and browser tests on every PR and push to main
- [x] Browser tests with Playwright (`npm run test:e2e`, `tests/e2e/`), including offline and screen-reader names
- [x] Markers out of the Tab order; Enter on the map jumps to the nearest peak in the list
- [x] Printable route card
- [x] Split country data supported (`split: true`: `<ISO>.lite.json` plus `<ISO>.details-<n>.json`); waiting on the data build
- [x] Offline and installable (`public/sw.js`, manifest, icons)
- [x] Screen-reader names reviewed from the accessibility tree and cleaned up

Fifth batch (branch `claude/round-five`):

- [x] Published on GitHub Pages: https://tomb655.github.io/mountain-map/ (`npm run deploy` from an up-to-date main)
- [x] A page per peak and country (`deploy/pages.mjs`, run by `npm run deploy`) with title, description, preview tags and picture (`public/og-image.png`), plus `sitemap.xml`; Copy link shares the peak's page
- [x] About, data sources, safety and privacy page (`public/about.html`)
- [x] Report a problem: a GitHub issue form with the peak filled in (`.github/ISSUE_TEMPLATE/peak-problem.yml`)
- [x] Trips: add peaks, reorder, see them numbered on the map, share as `#/trip?p=…`, print
- [x] QR code on printed route cards and trips (uqr, loaded on first use)
- [x] Split data for IT, AT, CH, FR is live

Still to do:

- [ ] A listen-through with a real screen reader. The names are checked from the accessibility tree, but VoiceOver itself couldn't be driven here
- [ ] Switch on the workflows in `deploy/github-workflows/` (tests on every PR, publish on every merge): needs `gh auth refresh -h github.com -s workflow`
- [ ] Submit `https://tomb655.github.io/mountain-map/sitemap.xml` in Google Search Console (needs the owner's Google account); a project site can't have its own robots.txt
- [x] Link kinds and photos (from data PR #13): the forecast and Wikipedia buttons use `kind`, the Links section is grouped by kind, and a peak's photo shows under the buttons with its credit. Commons only serves standard thumbnail widths (500 and 960 work, 640 is refused), so the panel builds a 500 px `/thumb/` address from the full file
- [x] Route lines checked with the real data: drawn, profiled and exported for the 10,429 peaks that have one

Eighth batch (branch `claude/round-eight`):

- [x] Review mode for checking the content: open the site with `?review`; mark each peak Looks right / Needs fixing with a note; Download notes gives JSON for the data build (`mountain-map-review-v1`, this browser only)
- [x] "Start by today": sunset at the peak (worked out in the page, in the peak's own time zone) less the longest typical time and an hour to spare; on the printed card too
- [x] Peak photos in the list and search results (Commons 120 px thumbnails) and on the printed card. Split countries' lite rows and `index.json` need `photo {url, thumb}` for their rows to show one (asked of the data build)
- [x] Peaks near me: opens the country you're in (or the nearest with data) and lists its peaks by distance
- [x] Published pages: schema.org structured data (Mountain, breadcrumbs, CollectionPage, WebSite), one h1 per page, descriptions ≤160 characters, canonical on About pages, robots.txt with the sitemap
- [x] Faster first load: main script 342 → 288 KB (102 → 85 KB compressed); clustering, translations, GPX and offline load on demand and are kept by the offline cache (v5)
- [x] Satellite view (Sentinel-2 cloudless by EOX, CC BY-NC-SA 4.0, no key), remembered as `mountain-map-base-v1`

Seventh batch (branch `claude/round-seven`):

- [x] AI-drafted badge and warnings removed (the owner is checking the content); a plain mountain-safety line stays, and computed routes are still marked Estimated
- [x] Climb and Distance filters (`climb=`, `dist=` in links). They need `normalRoute.ascentM` / `distanceKm` in the light files of split countries (asked of the data build); until then they hide nothing there and say so
- [x] Printed route card: a small OpenTopoMap map of the route (tiles fetched only when printing), above the elevation profile
- [x] Peak photo as the link-preview picture on its peak page
- [x] Trips draw every peak's route and total the walking distance
- [x] Speed: opening a peak in Italy, Spain or Norway on a slow 4G phone with nothing cached takes 0.7-0.9 s (details file 83-130 KB compressed); no trimming needed
- [x] Accessibility: Escape closes the trip and Your climbs panels and returns focus; the language picker switches in place (no reload); 24 px target for the Your climbs link
- [x] About page in German, French and Italian; country pages in four languages (`/de/c/CH/` …) with hreflang. Peak pages stay English (three more copies would about quadruple the site)
- [x] Save a trip for offline (data files plus up to 400 tiles around the routes)

Sixth batch (branch `claude/round-six`):

- [x] Weather filter: peaks with a good summit forecast today, tomorrow or at the weekend (Open-Meteo, grouped into ~20 km cells, cached for an hour)
- [x] Download GPX for a peak or a trip (summit waypoints, plus the route as a track where `route.line` exists)
- [x] Route line on the map and an elevation profile in the panel, when the record has `route.line`; nothing changes without it
- [x] Your climbs (`#/climbs`): totals, progress per country, recent climbs, green dots on the map, a picture to share
- [x] Faster first load: `public/geo/countries.web.geojson` (made by `node deploy/simplify-geo.mjs`; rerun when the outlines or the country list change) is 194 KB compressed instead of 684 KB, and is preloaded. World map on a slow 4G phone: about 5.9 s → 3.5 s
- [x] Interface in German, French and Italian (`src/i18n.ts`; machine-drafted, peak names and routes stay English)
- [x] A weekly scheduled task (Mondays, on the owner's computer) drafts proposed fixes for new "peak data" issues into the shared notes folder, `peak-reports/`. It posts and changes nothing

### Ninth batch

- [x] Peaks with no start, parking, distance, climb, time or route line show the route note in one highlighted line instead of five rows of "Unknown"
- [x] "✓ Checked" label (with the date) for peaks the owner marked "Looks right" in review mode (`checkedOn`), and a filter "Only routes checked by the site owner" (`checked=1` in links). Review mode counts and skips checked peaks. Waits on the data build carrying `checkedOn`
- [x] Search reads `data/index.v2.json` (compact: columns and rows, region lookup, photo thumbnail column) when present, else `index.json`
- [x] Browse by range: a Range choice in the list (the country's regions, biggest first, with counts) lists just that range and frames it on the map
- [x] Phone only: the satellite switch is a round button at the top right of the visible map (it was hidden behind the cards), the checking bar moves into the peak sheet, and "Peaks near me" is a full 44 px touch target. Desktop is unchanged
- [ ] Tests on every PR (`.github/workflows/test.yml`, on branch `claude/ci`): needs the GitHub login to have the `workflow` permission before it can be pushed

## Requests for the data build

- **Route line** (asked 2027-01-01): `route.line: [[lat, lon, eleM], …]` in the full record (not the lite file), simplified to about 10 m, for a line on the map and an elevation profile.
- **Link `kind`**: `"guidebook" | "hut" | "webcam" | "forecast" | "wiki" | "other"` on each link.
- **Photo**, optional: `photo: {url, thumb, author, license, page}` from Wikimedia Commons (Wikidata P18), attribution-only licences.

- **`public/data/index.json`**: one row per peak across all countries: `{id, name, region, iso, heightM, heightFt, difficulty}`. Search uses it when present; without it, search covers only countries already opened.
- **`peakCount`** (and optionally `groupName`, `area`) in `countries.json`, for the world card.
- **`gearNeeded`: helmet is listed for every peak in 37 of 42 countries** (e.g. all 2,278 in Austria, all 1,338 in France), which makes the Helmet filter useless. Probably a default that should apply only to scrambles and higher.
- A `kind` on each link (`wikipedia | forecast | guide | osm`); the panel matches labels for now.

- **Photo in lite rows and `index.json`** (asked 2027-01-01): `photo: {url, thumb}` so list and search rows in split countries show a picture.
- **`checkedOn: "YYYY-MM-DD"`** (asked 2027-01-01) on the full/details record and the lite row, from the owner's review notes file (`mountain-map-checks-*.json`, rows with `verdict: "looks-right"`, date from `checkedAt`).
- **Compact search index** (asked 2027-01-01): `data/index.v2.json` as `{"v":2,"cols":["id","name","region","iso","heightM","heightFt","difficulty","thumb"],"regions":[...],"rows":[[...]]}`, region as an index into `regions`. Keep `index.json` until the new one is live.
- **Slimmer `countries.json`** (asked 2027-01-02): move the build-only fields (`sourceOptions`, `notes`, `source`, `borderToleranceKm`, about 4 KB gzip) to a build-side file such as `data/countries.build.json`. The front end bundles `countries.json` whole and never reads them. No front-end change is needed either way.
- **Possible duplicate**: Turkey has two "Gudashev" at 3,406 m about 5 km apart (TR-osm7310788073, TR-osm7312123648).

## Notes for whoever picks this up

- `window.mountainMap` exposes `map`, `enterCountry`, `backToWorld`, `markerById` and `configByIso` for automated checks.
- Tests: `npm test` (unit and data contract, Node's own runner) and `npm run test:e2e` (Playwright; first run `npx playwright install chromium`).
- Peak pages: `deploy/pages.mjs` copies the built `index.html` for each peak (`/p/<id>/`) and country (`/c/<ISO>/`), so chat apps and search engines (which don't run the app or read the `#` part) see that peak. `src/router.ts` `adoptPathRoute` turns such an address back into the usual hash route.
- Publishing: `npm run deploy` builds with the `/mountain-map/` base and force-pushes `dist/` as the only commit on `gh-pages`. Run it after merging to main; GitHub updates the site a minute or two later.
- The service worker only registers in the built site. After changing `public/sw.js`, bump its `VERSION` so old caches are cleared.
- localStorage keys: `mountain-map-filters-v1`, `mountain-map-list-v1`, `mountain-map-units-v1`, `mountain-map-climbed-v1`, `mountain-map-climbed-filter-v1`, `mountain-map-countries-hidden-v1`, `mountain-map-trip-v1`, `mountain-map-lang-v1`, `mountain-map-review-v1`, `mountain-map-base-v1`. sessionStorage: `mountain-map-weather-v1`.
- The climbed filter is deliberately kept out of the URL: it's personal, so a shared link shouldn't depend on the sharer's list.
- Translations: add a row to `WORDS` in `src/i18n.ts` when you add interface text (or a regex to `PATTERNS` when it has numbers in it). Text inside `[lang=en]` and the map panes is never touched.
- A shared link's filters apply without being saved, so opening someone's link doesn't overwrite your own saved filters until you change one.

## Redesign: sidebar layout with light and dark modes (design A)

Chosen from the mockups (Clean slate, sidebar, version A · Tabs).

- Desktop: one sidebar on the left (brand, search, tabs List | Filters | open peak | Trip). The map sits beside it, not under it.
- Quick filter buttons over the map (Difficulty, Time, Climb, Month, Weather, Gear) drive the same controls as the Filters tab.
- Peak: Mountain forecast, Climbed and Add to trip up front; the other links and tools under More.
- Filters: difficulty as chips, the day as a grid, gear and route information as switches, a Reset / Show N peaks footer.
- Map controls in a small dock (zoom, satellite, light/dark), with the country card beside it. The key moved into the country card on desktop (names shown with the counts); phones keep the key strip.
- Light and dark modes: follows the device, with a switch in the dock (saved in this browser). Dark dims the map tiles a little.
- Font: Atkinson Hyperlegible, served from the site (public/fonts, SIL Open Font License).
- Phones keep their own layout (sheets and full-screen filters); they get the new colours and dark mode but no new desktop-only parts. No phone theme switch yet: phones follow the device setting.

## Tenth batch: phones catch up, shortcuts, accessibility pass

- Phones: quick filter row in the top bar (menus open as a card along the bottom); List | Filters | Peak tabs along the top of the list and peak sheets (the one picked last shows); a light/dark button under the satellite switch.
- Keyboard shortcuts: / search, L list, F filters, P open peak, D dark mode (not while typing; inside the list, letters still jump to peaks by name). Listed on the About pages in all four languages.
- Desktop remembers whether you left off on the Filters tab.
- Tablets (721–1100 px): map credits fold behind a "Map credits" button so they don't run under the country card.
- Accessibility pass on the redesign: text contrast passes in both modes (lowest 4.8:1); edges of text boxes, menus and switches raised to 3:1; quick-filter and More menus close when you Tab out, with Home/End in the menus; the dark mode button keeps one name with a pressed state; switches respect reduced motion.

## Settings menu (after round ten)

- Country names no longer follow the pointer once you're inside a country (they're only for picking one on the world map).
- The yellow "Conditions change…" box is gone from every peak. A gear button next to Back to world opens **Settings**: dark mode, units, language, and a folded **Safety** note (planning not navigation, check a guidebook, map and forecast; ≈ Estimated routes are automatic). Report a problem and About this data stay at the foot of each peak.

## Eleventh batch

- Peak panel: each section heading folds it. On phones Gear, When to go, Hazards, Forecast, Nearby and Links start folded; desktop starts with everything open. A row of section links (Route, Gear, Season, Hazards, Forecast, Nearby, Links) stays at the top of the panel and jumps to a section. Fold choices carry to the next peak during a visit; printing shows everything.
- Search: ß, æ, ø, ł and similar match their plain spelling; words match in any order ("nevis ben"); one wrong letter is forgiven in words of four letters or more, shown as "Did you mean" only when nothing matches exactly. The last five peaks picked show when the empty box is focused, with Clear.
- List and map: pointing at a list row grows its marker (or rings its cluster); pointing at a marker lights up its row. From zoom 13, the routes of the peaks in view show as faint dashed lines (split countries fetch at most two detail files per move).
- Settings: hide climbed peaks (the same as Filters → Not climbed yet), a country to open on start, and Reset everything (with a warning to export the climbed list first). Satellite view was already remembered.
- A "New here?" tip at the top of the country list until dismissed.
- Trip: Compare side by side (height, prominence, difficulty, time, climb, distance, best months, specialist gear).
- Speed on a slow phone connection (live site, Slow 4G with a 4× slower CPU): first paint 1.1 s, world map ready 3.6 s, Italy's peaks 151 KB compressed. The country outlines (191 KB) are already preloaded, and big countries are already split into lite and detail files, so nothing more to ask of the data build for now.
- 200% zoom and phones on their side: a tighter top bar with no legend, and the sheets start below the filter buttons.

## Twelfth batch
- About pages share `public/page.css`, follow dark mode, and match the app's look. The no-JavaScript fallback on peak pages uses the same colours.
- Climb notes: with whom, route taken and a note for each climbed peak, kept in the browser and included in CSV and JSON exports. Your climbs shows them as a diary.
- The country card shows progress through its list ("✓ 57 of 282 Munros climbed"), with a button that shows the peaks not climbed yet.
- Trips: a day for each peak (kept in the trip link as `&d=`), that day's summit forecast when it is within the next week, drag to reorder by the grip (the ↑ ↓ buttons stay for the keyboard), and "over N days" in the total.
- Right-click or long-press the map for the height at that spot and the distance from the open peak, from Open-Meteo's free elevation service.
- Offline: a note under the brand, and countries not saved on this device are marked in the list and dashed grey on the world map.
- `main.ts` split: search is in `search.ts`, the height popup in `heighthere.ts`, trip dragging in `trip.ts`.
- Accessibility: recent peaks' Clear is now an option the arrow keys reach, the height and drag results are announced, and a test checks the new controls for names.
- No new data fields needed.

## Fourteenth batch

- **Dim map switch**: dark mode already dimmed the map tiles; Settings now has "Dim the map in dark mode" to turn that off (`mountain-map-dim-v1`, set before first paint). It's greyed out in light mode.
- **Larger text**: a Settings switch (`mountain-map-text-v1`) that scales the sidebar's content (peak panel, list, filters, trip, climbs, countries) by 1.18. The map and the floating cards stay the same size.
- **Height chart for a measured line**: once the 100 heights are in, the measuring card shows the same up-and-down chart as a peak's route (`profileHtml(line, { measured: true })`). Clicking a peak while measuring now adds it as a point instead of opening it.
- **Add to calendar**: the trip has an "Add to calendar" button when any peak has a day. It downloads an .ics file with one all-day event per dated peak: name, height, normal route time and the peak's link (`src/ics.ts`, unit-tested).
- **Search by height or range**: "over 4000", "4000m+", "above 3,000 ft", "under 1000" and "3000-3500" list peaks in that band, the open country's first. A number with no unit follows the units setting. Range names ("Cairngorms") show a "Range in …" result that opens the list on that range. A range goes above the peaks only when it matches better than any peak does.
- **Year view in Your climbs**: "By year" shows peaks, climbing (where the route has it) and the highest peak for each year, with a bar. The "Share as picture" picture can be of one year.
- **Asked the data session** for a slimmer `countries.json` (see Requests for the data build).

## Thirteenth batch
- The "Filters cleared" note stays until you next click or press a key (at least 2 s, at most 30 s), so a slow device can't hide it before it's seen. This also fixes a test that sometimes failed on GitHub.
- Phones:
  - Long-press shows the height, using our own detector, and the finger lifting no longer closes the popup.
  - The trip drag grip is finger-sized.
  - The sheets leave room for the offline bar.
- Translations for text with numbers in it: list progress, the trip total (now one span per piece), the height popup (translated in code, since the translator skips the map), and screen-reader announcements.
- Trips suggest the best day in the coming week for each peak, with Use it to set it.
- Measure a distance: the ruler button or M, with the climb up and down from up to 100 heights along the line.
- Settings → Backup: download everything in one file and restore it on another device. A reminder appears after 5 changes, and "Not now" waits another 15.
- `markers.ts` and `routes.ts` split out of `main.ts`. The trip card, Your climbs and the measuring tool load when first used. The first download went from 99.2 KB to 95.4 KB compressed.
- Request for the data build, not done: the app bundles `data/countries.json` whole (9 KB compressed), and about half of it is fields the site never reads (`sourceOptions`, `notes`, `source`, `borderToleranceKm`). A slim copy for the front end, or a Vite config to strip them (it would need a root `vite.config.ts`), would save about 4 KB.
