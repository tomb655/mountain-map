#!/usr/bin/env python3
"""Extract a country's named natural=peak and natural=volcano nodes (with an ele tag) from a local OpenStreetMap
extract and write them to data/cache/overpass-<ISO>.json, the cache that scripts/sources/overpass.js
reads. This replaces the Overpass query when the public servers are busy.

Peaks are kept if they are inside the country's outline in public/geo/countries.geojson, or within
--border-km of it (default 2; border summits often sit on the line).

Needs pyosmium (pip install osmium) and a Geofabrik extract (https://download.geofabrik.de/).
Usage: python3 scripts/osm-peaks.py <ISO> <extract.osm.pbf> [more.osm.pbf ...] [--border-km N]
"""
import json
import math
import os
import sys

import osmium

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
argv = sys.argv[1:]
border_km = 2.0
if "--border-km" in argv:
    i = argv.index("--border-km")
    border_km = float(argv[i + 1])
    del argv[i : i + 2]
if len(argv) < 2:
    sys.exit(__doc__)
iso, extracts = argv[0], argv[1:]

geo = json.load(open(os.path.join(ROOT, "public", "geo", "countries.geojson")))
feature = next((f for f in geo["features"] if f["properties"].get("iso") == iso), None)
if not feature:
    sys.exit(f"{iso} is not in public/geo/countries.geojson")
g = feature["geometry"]
polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]


def in_ring(lon, lat, ring):
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def inside(lon, lat):
    return any(in_ring(lon, lat, p[0]) and not any(in_ring(lon, lat, h) for h in p[1:]) for p in polys)


def dist_km(lon, lat):
    best = float("inf")
    k = math.cos(math.radians(lat))
    for p in polys:
        for ring in p:
            for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
                ax, ay = (x1 - lon) * k, y1 - lat
                bx, by = (x2 - lon) * k, y2 - lat
                dx, dy = bx - ax, by - ay
                t = max(0.0, min(1.0, -(ax * dx + ay * dy) / (dx * dx + dy * dy or 1e-12)))
                px, py = ax + t * dx, ay + t * dy
                best = min(best, math.hypot(px, py) * 111.32)
    return best


peaks = {}


class Handler(osmium.SimpleHandler):
    def node(self, n):
        t = n.tags
        if t.get("natural") not in ("peak", "volcano") or "ele" not in t or "name" not in t or not n.location.valid():
            return
        peaks[n.id] = {"type": "node", "id": n.id, "lat": n.location.lat, "lon": n.location.lon, "tags": dict(t)}


for ex in extracts:
    print(f"  reading {ex} ...", flush=True)
    Handler().apply_file(ex)

kept = [el for el in peaks.values() if inside(el["lon"], el["lat"]) or dist_km(el["lon"], el["lat"]) <= border_km]
out = {"version": 0.6, "generator": f"osm-peaks.py from {', '.join(os.path.basename(e) for e in extracts)}", "elements": kept}
path = os.path.join(ROOT, "data", "cache", f"overpass-{iso}.json")
os.makedirs(os.path.dirname(path), exist_ok=True)
json.dump(out, open(path, "w"))
print(f"{iso}: {len(kept)} named peaks kept of {len(peaks)} in the extract -> {os.path.relpath(path, ROOT)}")
