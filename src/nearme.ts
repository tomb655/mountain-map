// "Peaks near me": which country you're in (or the nearest one with data), from the country outlines.
// Your position is used here only: never stored or sent anywhere.
type Pt = { lat: number; lon: number };

function inRing(p: Pt, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p.lat !== yj > p.lat && p.lon < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Is the point inside this GeoJSON polygon or multipolygon (holes respected)? */
export function inGeometry(p: Pt, g: GeoJSON.Geometry | null | undefined): boolean {
  if (!g) return false;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  return polys.some((rings) => inRing(p, rings[0] as number[][]) && !rings.slice(1).some((h) => inRing(p, h as number[][])));
}

/** The country to show: the one you're in if it has data, else the data country whose outline is nearest. */
export function countryFor(p: Pt, features: GeoJSON.Feature[], hasData: (iso: string) => boolean): { iso: string; inside: boolean } | null {
  const withData = features.filter((f) => hasData(f.properties?.iso));
  const inside = withData.find((f) => inGeometry(p, f.geometry));
  if (inside) return { iso: inside.properties!.iso, inside: true };
  let best: { iso: string; d: number } | null = null;
  const cosLat = Math.cos((p.lat * Math.PI) / 180);
  for (const f of withData) {
    const g = f.geometry;
    const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
    for (const rings of polys)
      for (const [lon, lat] of rings[0] as number[][]) {
        const d = ((lon - p.lon) * cosLat) ** 2 + (lat - p.lat) ** 2;
        if (!best || d < best.d) best = { iso: f.properties!.iso, d };
      }
  }
  return best ? { iso: best.iso, inside: false } : null;
}
