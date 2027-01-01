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

// "/mountain-map/" on GitHub Pages, "/" in development. (No Vite env in the Node unit tests.)
const BASE: string = import.meta.env?.BASE_URL ?? "/";

/** The full URL for a route, on the map itself. */
export function urlFor(r: Route): string {
  return `${location.origin}${BASE}${location.search}${buildHash(r)}`;
}

/**
 * The link to share for a peak: its own page (deploy/pages.mjs writes one per peak, so chat apps show a
 * preview and search engines can find it). Filters, if any, ride along in the hash.
 */
export function shareUrlFor(r: Route): string {
  if (!r.peakId) return urlFor(r);
  const page = `${location.origin}${BASE}p/${encodeURIComponent(r.peakId)}/`;
  return r.params.toString() ? page + buildHash(r) : page;
}

/** A peak page ("/p/CH-osm123/") or country page ("/c/CH/") as a route, or null for anything else. */
export function routeFromPath(pathname = location.pathname): Route | null {
  if (!pathname.startsWith(BASE)) return null;
  const rest = pathname.slice(BASE.length);
  const peak = rest.match(/^p\/([^/]+)\/?(?:index\.html)?$/);
  if (peak) {
    const id = decodeURIComponent(peak[1]);
    return { iso: id.split("-")[0].toUpperCase(), peakId: id, params: new URLSearchParams() };
  }
  // Country pages also come in German, French and Italian: /de/c/CH/ and so on.
  const country = rest.match(/^(?:(?:de|fr|it)\/)?c\/([A-Za-z]{2,3})\/?(?:index\.html)?$/);
  if (country) return { iso: country[1].toUpperCase(), peakId: null, params: new URLSearchParams() };
  return null;
}

/**
 * Opened from a peak or country page: move to the map's own address, keeping any hash (which wins),
 * so Back, reloads and the rest of the app work as usual.
 */
export function adoptPathRoute() {
  const r = routeFromPath();
  if (!r) return;
  history.replaceState(null, "", `${BASE}${location.search}${location.hash || buildHash(r)}`);
}
