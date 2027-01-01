#!/usr/bin/env bash
# Runs the per-country data pipeline after a country has been extracted and built once.
#   scripts/country-pipeline.sh <ISO> <extract.osm.pbf> [more.osm.pbf ...]
# Needs a Python with pyosmium in $OSM_PY (default: python3) and Node. Steps:
#   1. settlements, route tiles and route estimates from the OSM extract(s)
#   2. Wikipedia, Wikidata prominence and Camptocamp links (free APIs, no key)
#   3. build, then Commons photos (which read the built file), then build again and validate
# After all countries are done, run: node scripts/build-index.js && node scripts/split-country.js && npm test
set -euo pipefail
cd "$(dirname "$0")/.."
iso="$1"; shift
py="${OSM_PY:-python3}"

"$py" -I scripts/osm-places.py "$iso" "$@"
"$py" -I scripts/osm-tiles.py "$iso" "$@"
node scripts/estimate-routes.js "$iso"
node scripts/fetch-wikipedia-links.js "$iso"
# DoBIH countries (GB, IE) already have prominence; the Wikidata step reads the OSM peak cache.
[ -f "data/cache/overpass-$iso.json" ] && node scripts/fetch-wikidata-prominence.js "$iso"
node scripts/fetch-camptocamp.js "$iso"
node scripts/build-country.js "$iso"
node scripts/fetch-commons-photos.js "$iso"
node scripts/build-country.js "$iso"
node scripts/validate.js "$iso" | tail -1
