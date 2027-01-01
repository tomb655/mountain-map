#!/usr/bin/env python3
"""Extract a country's named natural=peak and natural=volcano nodes (with an ele tag) from a local OpenStreetMap
extract and write them to data/cache/overpass-<ISO>.json, the cache that scripts/sources/overpass.js
reads. This replaces the Overpass query when the public servers are busy.

Peaks are kept if they are inside the country's outline in public/geo/countries.geojson, or within
--border-km of it (default 2; border summits often sit on the line).

Needs pyosmium (pip install osmium) and a Geofabrik extract (https://download.geofabrik.de/).
Usage: python3 scripts/osm-peaks.py <ISO> <extract.osm.pbf> [more.osm.pbf ...] [--border-km N] [--side LAT,LON]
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
side_ref = None
if "--side" in argv:
    # --side LAT,LON: keep only peaks on the same side of OSM's national borders (admin_level=2)
    # as this reference point, or within 100 m of a border. For countries whose extracts overlap
    # a neighbour and whose Natural Earth outline is too coarse (Poland and Slovakia in the Tatras).
    i = argv.index("--side")
    side_ref = tuple(float(v) for v in argv[i + 1].split(","))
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


border_ways = {}  # way id -> national border segments (lon1, lat1, lon2, lat2); ids dedupe overlapping extracts


own_ways = set()  # way ids in this country's own national boundary relation


class OwnBorder(osmium.SimpleHandler):
    """Collects the ways of the country's admin_level=2 relation (by ISO 3166-1 code).

    Counting crossings of only the country's own boundary makes the side test a true inside/outside
    test; counting every national border fails where a line passes through a third country (Korab,
    on the Albania-North Macedonia border, looked like Kosovo)."""

    def relation(self, r):
        t = r.tags
        if t.get("boundary") == "administrative" and t.get("admin_level") == "2" and iso in (t.get("ISO3166-1"), t.get("ISO3166-1:alpha2")):
            own_ways.update(m.ref for m in r.members if m.type == "w")


class BorderHandler(osmium.SimpleHandler):
    def way(self, w):
        t = w.tags
        if own_ways:
            if w.id not in own_ways:
                return
        elif t.get("boundary") != "administrative" or t.get("admin_level") != "2":
            return
        pts = [(n.lon, n.lat) for n in w.nodes if n.location.valid()]
        border_ways[w.id] = [(a[0], a[1], b[0], b[1]) for a, b in zip(pts, pts[1:])]


for ex in extracts:
    print(f"  reading {ex} ...", flush=True)
    Handler().apply_file(ex)
    if side_ref:
        OwnBorder().apply_file(ex)
if side_ref:
    print(f"  {len(own_ways)} ways in the {iso} boundary relation" if own_ways else f"  no {iso} boundary relation found: using every national border", flush=True)
    for ex in extracts:
        BorderHandler().apply_file(ex, locations=True, idx="flex_mem")


def crosses(p, q, a, b):
    def orient(o, u, v):
        return (u[0] - o[0]) * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0])
    d1, d2 = orient(a, b, p), orient(a, b, q)
    d3, d4 = orient(p, q, a), orient(p, q, b)
    return (d1 > 0) != (d2 > 0) and (d3 > 0) != (d4 > 0)


def same_side(el):
    """Even number of border crossings on the straight line to the reference point, or on the border."""
    p = (el["lon"], el["lat"])
    q = (side_ref[1], side_ref[0])
    k = math.cos(math.radians(el["lat"]))
    n = 0
    for x1, y1, x2, y2 in border:
        ax, ay, bx, by = (x1 - p[0]) * k, y1 - p[1], (x2 - p[0]) * k, y2 - p[1]
        dx, dy = bx - ax, by - ay
        t = max(0.0, min(1.0, -(ax * dx + ay * dy) / (dx * dx + dy * dy or 1e-12)))
        if math.hypot(ax + t * dx, ay + t * dy) * 111.32 < 0.1:
            return True
        if crosses(p, q, (x1, y1), (x2, y2)):
            n += 1
    return n % 2 == 0


border = [seg for segs in border_ways.values() for seg in segs]
kept = [el for el in peaks.values() if inside(el["lon"], el["lat"]) or dist_km(el["lon"], el["lat"]) <= border_km]
if side_ref:
    print(f"  {len(border)} border segments; keeping peaks on the side of {side_ref}")
    kept = [el for el in kept if same_side(el)]
out = {"version": 0.6, "generator": f"osm-peaks.py from {', '.join(os.path.basename(e) for e in extracts)}", "elements": kept}
path = os.path.join(ROOT, "data", "cache", f"overpass-{iso}.json")
os.makedirs(os.path.dirname(path), exist_ok=True)
json.dump(out, open(path, "w"))
print(f"{iso}: {len(kept)} named peaks kept of {len(peaks)} in the extract -> {os.path.relpath(path, ROOT)}")
