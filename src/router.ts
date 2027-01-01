// Shareable URLs. The hash holds the view: "#/CH", "#/CH/CH-osm414760065", with filters as a query
// string, e.g. "#/CH?d=easy,moderate&min=2500". Works on any static host, no server routing needed.

export interface Route {
  iso: string | null;
  peakId: string | null;
  params: URLSearchParams;
}

export function parseHash(hash = location.hash): Route {
  const raw = hash.replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  const [iso, peakId] = path.split("/").map((s) => decodeURIComponent(s || ""));
  return {
    iso: iso ? iso.toUpperCase() : null,
    peakId: peakId || null,
    params: new URLSearchParams(query),
  };
}

export function buildHash(r: Route): string {
  if (!r.iso) return "";
  let h = `#/${r.iso}`;
  if (r.peakId) h += `/${encodeURIComponent(r.peakId)}`;
  const q = r.params.toString();
  // URLSearchParams encodes commas; keep them readable in shared links.
  if (q) h += `?${q.replace(/%2C/g, ",")}`;
  return h;
}

/** The full shareable URL for a route. */
export function urlFor(r: Route): string {
  return `${location.origin}${location.pathname}${location.search}${buildHash(r)}`;
}
