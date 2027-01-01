"""Writes data/cache/places-<ISO>.json: every named city, town, village and hamlet in local OSM extracts.

scripts/estimate-routes.js uses it to name the nearest settlement for remote summits (Sarek, the
Norwegian fells) whose route tiles hold no village. Usage:
  python scripts/osm-places.py <ISO> <extract.osm.pbf> [more extracts...]
"""
import json
import sys
from pathlib import Path

import osmium

KINDS = {"city", "town", "village", "hamlet"}


class Places(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.out = {}

    def node(self, n):
        kind = n.tags.get("place")
        name = n.tags.get("name")
        if kind in KINDS and name:
            self.out[n.id] = {"name": name, "place": kind, "lat": round(n.location.lat, 5), "lon": round(n.location.lon, 5)}


def main():
    iso, extracts = sys.argv[1], sys.argv[2:]
    h = Places()
    for ex in extracts:
        h.apply_file(ex)
    dest = Path(__file__).resolve().parent.parent / "data" / "cache" / f"places-{iso}.json"
    dest.write_text(json.dumps(list(h.out.values()), ensure_ascii=False))
    print(f"{iso}: {len(h.out)} named places -> {dest}")


if __name__ == "__main__":
    main()
