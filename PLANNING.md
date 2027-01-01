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

Ticked as features land on the `claude/site-features-06fd23` branch.

- [x] Shareable URLs and history (`src/router.ts`; `toParams`/`fromParams` in `filters.ts`)
- [x] Peak list view (`src/list.ts`)
- [x] Status counts, zoom to results, clusters ringed by difficulty mix; fits and flights allow for the list and panel
- [x] Panel improvements: quick actions, m/ft toggle (`src/units.ts`), previous/next with ← →, focus in and back out
- [x] Climbed list with progress, filter, CSV/JSON export and import (`src/climbed.ts`)
- [x] World view country list
- [x] Accessibility, part 1: search combobox ARIA, inert closed panel, Escape closes filters, focus rings, reduced motion
- [ ] Mobile bottom sheet that drags between heights; full-screen filters with a "Show N peaks" button
- [ ] Markers reachable by keyboard in a sensible order (Leaflet makes them focusable, but in DOM order)
- [ ] Contrast check on pale "estimated" icons and the grey "not rated" segment of cluster rings
- [ ] World view: peak counts before a country is opened (needs `peakCount` in `countries.json`)
- [ ] Only rebuild markers when the filtered set actually changes (today every filter change rebuilds them all)

## Notes for whoever picks this up

- `window.mountainMap` exposes `map`, `enterCountry`, `backToWorld` and `markerById` for automated checks.
- localStorage keys: `mountain-map-filters-v1`, `mountain-map-list-v1`, `mountain-map-units-v1`, `mountain-map-climbed-v1`, `mountain-map-climbed-filter-v1`.
- The climbed filter is deliberately kept out of the URL: it's personal, so a shared link shouldn't depend on the sharer's list.
- A shared link's filters apply without being saved, so opening someone's link doesn't overwrite your own saved filters until you change one.
