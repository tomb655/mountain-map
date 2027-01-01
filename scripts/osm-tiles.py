#!/usr/bin/env python3
"""Cut the route estimator's map tiles from a local OpenStreetMap extract, instead of asking the
public Overpass servers (which throttle large jobs).

Writes data/cache/routes/<ISO>/<ty>_<tx>.json in the same Overpass-JSON shape that
scripts/estimate-routes.js downloads, so the estimator then runs entirely from cache.

Needs pyosmium (pip install osmium) and one or more .osm.pbf extracts from
https://download.geofabrik.de/ (free, ODbL), saved under data/raw/osm/.

Usage: python3 scripts/osm-tiles.py <ISO> <extract.osm.pbf> [more.osm.pbf ...] [--force]
"""
import json
import math
import os
import sys

import osmium

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = [a for a in sys.argv[1:] if not a.startswith("--")]
force = "--force" in sys.argv
if len(args) < 2:
    sys.exit(__doc__)
iso, extracts = args[0], args[1:]

# Must match scripts/estimate-routes.js.
SPARSE = iso in ("GB", "IE")
TILE = 0.2 if SPARSE else 0.1
RING = 1

mountains = json.load(open(os.path.join(ROOT, "public", "data", f"{iso}.json")))
cache = os.path.join(ROOT, "data", "cache", "routes", iso)
os.makedirs(cache, exist_ok=True)

need = set()
for m in mountains:
    ty, tx = math.floor(m["lat"] / TILE), math.floor(m["lon"] / TILE)
    for dy in range(-RING, RING + 1):
        for dx in range(-RING, RING + 1):
            need.add((ty + dy, tx + dx))
if not force:
    need = {t for t in need if not os.path.exists(os.path.join(cache, f"{t[0]}_{t[1]}.json"))}
print(f"{iso}: {len(need)} tiles to cut from {', '.join(os.path.basename(e) for e in extracts)}")
if not need:
    sys.exit(0)

tiles = {t: {} for t in need}  # tile -> {(type, id): element}

LIFTS = {"cable_car", "gondola", "mixed_lift", "chair_lift"}
PLACES = {"city", "town", "village"}
if iso in ("NO", "SE", "IS"):
    PLACES.add("hamlet")  # rural Norway: most settlements near the fells are mapped as hamlets


def tile_of(lat, lon):
    return (math.floor(lat / TILE), math.floor(lon / TILE))


def node_wanted(t):
    return (
        t.get("aerialway") == "station"
        or t.get("railway") in ("station", "halt")
        or (t.get("amenity") == "parking" and "name" in t)
        or t.get("place") in PLACES
    )


class Handler(osmium.SimpleHandler):
    def node(self, n):
        t = n.tags
        if not node_wanted(t) or not n.location.valid():
            return
        lat, lon = n.location.lat, n.location.lon
        key = tile_of(lat, lon)
        if key in tiles:
            tiles[key][("node", n.id)] = {
                "type": "node", "id": n.id, "lat": round(lat, 7), "lon": round(lon, 7), "tags": dict(t),
            }

    def way(self, w):
        t = w.tags
        highway = "highway" in t
        lift = t.get("aerialway") in LIFTS
        parking = t.get("amenity") == "parking" and "name" in t
        if not (highway or lift or parking):
            return
        geom, ids = [], []
        for nd in w.nodes:
            if not nd.location.valid():
                return
            geom.append({"lat": round(nd.location.lat, 7), "lon": round(nd.location.lon, 7)})
            ids.append(nd.ref)
        touched = {tile_of(g["lat"], g["lon"]) for g in geom} & tiles.keys()
        if not touched:
            return
        tags = dict(t)
        if parking and not highway and not lift:
            lat = sum(g["lat"] for g in geom) / len(geom)
            lon = sum(g["lon"] for g in geom) / len(geom)
            el = {"type": "way", "id": w.id, "center": {"lat": round(lat, 7), "lon": round(lon, 7)}, "tags": tags}
        else:
            el = {"type": "way", "id": w.id, "nodes": ids, "geometry": geom, "tags": tags}
        for key in touched:
            tiles[key][("way", w.id)] = el


for ex in extracts:
    print(f"  reading {ex} ...", flush=True)
    Handler().apply_file(ex, locations=True, idx="flex_mem")

for (ty, tx), els in tiles.items():
    out = {"version": 0.6, "generator": "osm-tiles.py from a Geofabrik extract", "elements": list(els.values())}
    with open(os.path.join(cache, f"{ty}_{tx}.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
print(f"  wrote {len(tiles)} tiles to {os.path.relpath(cache, ROOT)}")
