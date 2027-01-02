import type { Photo, CountryConfig, Difficulty } from "./types";
export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Lower case, accents and punctuation removed: for matching names. */
const LETTERS: Record<string, string> = { ß: "ss", æ: "ae", ø: "o", œ: "oe", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i" };
export const normalise = (s: string) =>
  s.toLowerCase().replace(/[ßæøœłđðþı]/g, (c) => LETTERS[c]).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Upper end of a typical time in hours: "4.5-6" -> 6, "2 days (hut night)" -> 48, "about a week" -> 168, "" or text with no time -> null. */
export function maxHoursOf(v: string | number | null | undefined): number | null {
  if (v == null || v === "") return null;
  const s = String(v);
  const weeks = s.match(/(\d+(?:\.\d+)?)\s*weeks?/i);
  if (weeks) return Number(weeks[1]) * 7 * 24;
  if (/week/i.test(s)) return 7 * 24;
  const days = s.match(/(\d+(?:\.\d+)?)\s*days?/i);
  if (days) return Number(days[1]) * 24;
  if (/day/i.test(s)) return 24;
  const nums = s.match(/\d+(?:\.\d+)?/g);
  return nums ? Math.max(...nums.map(Number)) : null;
}

/**
 * A Commons thumbnail when the data's thumb is the full-size file. Commons only serves its standard
 * widths (e.g. 500 and 960; 640 is refused), so stick to those.
 */
export function thumbUrl(p: Photo, width: 120 | 250 | 500 | 960 = 500): string {
  // Commons serves thumbnails only at its standard widths (120, 250, 500, 960…; 640 fails).
  // The data's own thumbnail is the 500 px one: use it as given.
  if (width === 500 && p.thumb && p.thumb !== p.url) return p.thumb;
  const orig = p.url?.match(/^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/([0-9a-f])\/([0-9a-f]{2})\/([^/?#]+)$/);
  if (orig && !/\.(svg|tiff?)$/i.test(orig[4])) return `${orig[1]}/thumb/${orig[2]}/${orig[3]}/${orig[4]}/${width}px-${orig[4]}`;
  const src = p.thumb || p.url;
  // Already a thumbnail: ask for the width wanted.
  if (/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\/.+\/\d+px-[^/]+$/.test(src)) return src.replace(/\/\d+px-([^/]+)$/, `/${width}px-$1`);
  return src;
}

/** A small square picture of the peak for lists, or "" when it has no photo. */
export function miniPhoto(p: Photo | undefined): string {
  if (!p?.url || !/^https:\/\//.test(p.url)) return "";
  return `<img class="mini-photo" src="${esc(thumbUrl(p, 120))}" alt="" loading="lazy" decoding="async" width="40" height="40" />`;
}


/** Save a file from the page (GPX, the climbs picture, review notes). */
export function downloadFile(name: string, type: string, data: string | Blob) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A country's inclusion rule, e.g. "2,000 m+, 100 m prominence"; ruleLabel from the data wins over the single height. */
export function ruleText(cfg: Pick<CountryConfig, "minHeightFt" | "minHeightM" | "minProminenceM" | "ruleLabel">) {
  const n = (x: number) => x.toLocaleString("en-GB");
  return [
    cfg.ruleLabel || (cfg.minHeightFt ? `${n(cfg.minHeightFt)} ft+` : cfg.minHeightM ? `${n(cfg.minHeightM)} m+` : ""),
    cfg.minProminenceM ? `${cfg.minProminenceM} m prominence` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** Checked by the site owner: marked "Looks right" in review mode (checkedOn), or verified content. */
export const isChecked = (m: { checkedOn?: string; contentSource?: string }) => !!m.checkedOn || m.contentSource === "verified";

/**
 * Search index rows from either format: the original array of objects, or the compact one,
 * {v: 2, cols: [...], rows: [[...]], regions?: [...]} where a region may be an index into regions and
 * "thumb" a photo thumbnail URL.
 */
export function readIndex(data: unknown): { id: string; name: string; iso: string; heightM: number; region?: string; heightFt?: number; difficulty?: Difficulty | null; photo?: { url: string; thumb: string } }[] {
  type Row = ReturnType<typeof readIndex>[number];
  const ok = (r: Partial<Row> | null | undefined): r is Row => !!(r && r.id && r.name && r.iso);
  if (Array.isArray(data)) return data.filter(ok);
  const d = data as { v?: number; cols?: string[]; rows?: unknown[][]; regions?: string[] } | null;
  if (!d || d.v !== 2 || !Array.isArray(d.cols) || !Array.isArray(d.rows)) return [];
  const at = (k: string) => d.cols!.indexOf(k);
  const [iId, iName, iRegion, iIso, iH, iFt, iDiff, iThumb] = ["id", "name", "region", "iso", "heightM", "heightFt", "difficulty", "thumb"].map(at);
  const out: Row[] = [];
  for (const r of d.rows) {
    if (!Array.isArray(r)) continue;
    const region = iRegion >= 0 ? r[iRegion] : null;
    const thumb = iThumb >= 0 ? (r[iThumb] as string | null) : null;
    const row = {
      id: r[iId] as string,
      name: r[iName] as string,
      iso: r[iIso] as string,
      heightM: r[iH] as number,
      region: typeof region === "number" ? d.regions?.[region] : ((region as string | null) ?? undefined),
      heightFt: iFt >= 0 ? ((r[iFt] as number | null) ?? undefined) : undefined,
      difficulty: iDiff >= 0 ? ((r[iDiff] as Difficulty | null) ?? undefined) : undefined,
      photo: thumb ? { url: thumb, thumb } : undefined,
    };
    if (ok(row)) out.push(row);
  }
  return out;
}

/** True when a and b differ by at most one letter added, dropped, changed or swapped with its neighbour. */
export function nearlySame(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true; // one changed
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2); // two swapped
  }
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/**
 * How well a name matches a search (both already normalised): 0 the name starts with it, 1 a word
 * starts with it, 2 every searched word starts a word of the name (any order), 3 it appears inside
 * the name, 4 every word matches allowing one wrong letter (words of four letters or more), null no match.
 */
export function searchRank(name: string, q: string): number | null {
  if (!q) return null;
  if (name.startsWith(q)) return 0;
  if ((" " + name).includes(" " + q)) return 1;
  const qw = q.split(" ");
  const nw = name.split(" ");
  if (qw.every((w) => nw.some((x) => x.startsWith(w)))) return 2;
  if (name.includes(q)) return 3;
  const close = (w: string, x: string) =>
    x.startsWith(w) || (w.length >= 4 && (nearlySame(w, x.slice(0, w.length)) || nearlySame(w, x.slice(0, w.length + 1)) || nearlySame(w, x.slice(0, w.length - 1))));
  if (qw.some((w) => w.length >= 4) && qw.every((w) => nw.some((x) => close(w, x)))) return 4;
  return null;
}
