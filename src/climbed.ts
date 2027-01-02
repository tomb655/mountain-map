// Peaks you've climbed, kept in this browser (localStorage), with export and import so the list can be
// moved or backed up. Name, height and country are stored alongside each id so an export is readable
// without loading every country's data.
import type { Mountain } from "./types";

export interface ClimbedEntry {
  id: string;
  name: string;
  heightM: number;
  iso: string;
  /** YYYY-MM-DD, optional. */
  date?: string;
  /** Who you went with, the route you took, and anything else: all optional, all yours. */
  with?: string;
  route?: string;
  note?: string;
}
export type NoteField = "with" | "route" | "note";
export const NOTE_FIELDS: NoteField[] = ["with", "route", "note"];

const KEY = "mountain-map-climbed-v1";
const entries = new Map<string, ClimbedEntry>();
try {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]");
  if (Array.isArray(saved)) for (const e of saved) if (e && typeof e.id === "string") entries.set(e.id, e);
} catch {
  /* ignore a corrupt store */
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify([...entries.values()]));
  } catch {
    /* private mode: the list lasts for this visit only */
  }
  window.dispatchEvent(new Event("climbedchange"));
}

const isoOf = (id: string) => id.split("-")[0];

export const isClimbed = (id: string) => entries.has(id);
export const climbedEntry = (id: string) => entries.get(id);
export const climbedCount = (list: Mountain[]) => list.reduce((n, m) => n + (entries.has(m.id) ? 1 : 0), 0);
export const totalClimbed = () => entries.size;
export const climbedEntries = (): ClimbedEntry[] => [...entries.values()];
export const climbedInCountry = (iso: string) => [...entries.values()].filter((e) => e.iso === iso).length;

export function setClimbed(m: Mountain, on: boolean) {
  if (on) entries.set(m.id, { ...entries.get(m.id), id: m.id, name: m.name, heightM: m.heightM, iso: isoOf(m.id) });
  else entries.delete(m.id);
  save();
}

export function setClimbedDate(id: string, date: string) {
  const e = entries.get(id);
  if (!e) return;
  if (date) e.date = date;
  else delete e.date;
  save();
}

export function setClimbedNote(id: string, field: NoteField, value: string) {
  const e = entries.get(id);
  if (!e) return;
  const v = value.trim().slice(0, 2000);
  if (v) e[field] = v;
  else delete e[field];
  save();
}

// ---------- Filter: all / climbed / not yet ----------
export type ClimbedFilter = "all" | "climbed" | "todo";
const FKEY = "mountain-map-climbed-filter-v1";
let filter: ClimbedFilter = "all";
try {
  const f = localStorage.getItem(FKEY);
  if (f === "climbed" || f === "todo") filter = f;
} catch {
  /* ignore */
}
export const getClimbedFilter = () => filter;
export function setClimbedFilter(f: ClimbedFilter) {
  filter = f;
  try {
    localStorage.setItem(FKEY, f);
  } catch {
    /* ignore */
  }
}
export function passesClimbed(m: Mountain) {
  return filter === "all" || (filter === "climbed") === entries.has(m.id);
}

// ---------- Export / import ----------
function sorted() {
  return [...entries.values()].sort((a, b) => a.iso.localeCompare(b.iso) || b.heightM - a.heightM);
}

const csvCell = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function exportCsv(): string {
  const rows = [["country", "name", "height_m", "date_climbed", "id", "with", "route", "notes"]];
  for (const e of sorted()) rows.push([e.iso, e.name, String(e.heightM), e.date ?? "", e.id, e.with ?? "", e.route ?? "", e.note ?? ""]);
  return rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

export function exportJson(): string {
  return JSON.stringify({ app: "mountain-map", version: 1, climbed: sorted() }, null, 2);
}

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  const [head, ...rest] = rows.filter((r) => r.some((x) => x.trim()));
  if (!head) return [];
  const keys = head.map((h) => h.trim().toLowerCase());
  return rest.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

/** Merge an exported CSV or JSON file into the list. Returns how many peaks were added. */
export function importText(text: string): number {
  let items: Partial<ClimbedEntry>[] = [];
  const trimmed = text.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    const data = JSON.parse(trimmed);
    items = Array.isArray(data) ? data : Array.isArray(data?.climbed) ? data.climbed : [];
  } else {
    items = parseCsv(text).map((r) => ({
      id: r.id,
      name: r.name,
      heightM: Number(r.height_m),
      iso: r.country,
      date: r.date_climbed || undefined,
      with: r.with || undefined,
      route: r.route || undefined,
      note: r.notes || undefined,
    }));
  }
  let added = 0;
  for (const it of items) {
    if (!it || typeof it.id !== "string" || !it.id) continue;
    if (!entries.has(it.id)) added++;
    const old = entries.get(it.id);
    const date = typeof it.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(it.date) ? it.date : old?.date;
    const notes: Partial<Record<NoteField, string>> = {};
    for (const f of NOTE_FIELDS) {
      const v = typeof it[f] === "string" && it[f]!.trim() ? it[f]!.trim().slice(0, 2000) : old?.[f];
      if (v) notes[f] = v;
    }
    entries.set(it.id, {
      id: it.id,
      name: String(it.name ?? it.id),
      heightM: Number(it.heightM) || 0,
      iso: String(it.iso || isoOf(it.id)),
      ...(date ? { date } : {}),
      ...notes,
    });
  }
  save();
  return added;
}
