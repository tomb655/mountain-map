// Checks the published data still has the shape the front end relies on. It reads public/data only;
// the data build's own checks are in scripts/validate.js. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { maxHoursOf, distanceKm } from "../src/util.ts";

const LINK_KINDS = new Set(["forecast", "wiki", "guidebook", "hut", "webcam", "other"]);

const dir = new URL("../public/data/", import.meta.url);
const DIFF = new Set(["easy", "moderate", "challenging", "serious", "technical", null, undefined]);
const MONTHS = new Set(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]);

const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^[A-Z]{2}\.json$/.test(f)) : [];

test("data/countries.json lists every country file", { skip: !files.length && "no data" }, () => {
  const countries = JSON.parse(readFileSync(new URL("../../data/countries.json", dir), "utf8"));
  const listed = new Set(countries.map((c: { iso: string }) => c.iso));
  for (const f of files) assert.ok(listed.has(f.slice(0, 2)), `${f} is not in countries.json`);
});

for (const f of files) {
  const iso = f.slice(0, 2);
  test(`${iso}: peaks have the fields the map uses`, () => {
    const list = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
    assert.ok(Array.isArray(list), "file is an array");
    const ids = new Set<string>();
    const problems: string[] = [];
    for (const m of list) {
      const p = (msg: string) => problems.length < 10 && problems.push(`${m.id ?? "?"}: ${msg}`);
      if (typeof m.id !== "string" || !m.id.startsWith(`${iso}-`)) p("id must start with the ISO code and a hyphen");
      if (ids.has(m.id)) p("duplicate id");
      ids.add(m.id);
      if (typeof m.name !== "string" || !m.name) p("no name");
      if (!(Math.abs(m.lat) <= 90 && Math.abs(m.lon) <= 180)) p("bad lat/lon");
      if (!(m.heightM > 0)) p("no heightM");
      if (!DIFF.has(m.difficulty)) p(`unknown difficulty ${m.difficulty}`);
      if (!Array.isArray(m.links)) p("links is not an array");
      // Optional fields: fine to leave out, but must have the right shape when present.
      for (const l of m.links ?? []) if (l.kind != null && !LINK_KINDS.has(l.kind)) p(`unknown link kind ${l.kind}`);
      const line = m.route?.line;
      if (line != null) {
        if (!Array.isArray(line) || line.length < 2 || line.some((q: unknown) => !Array.isArray(q) || q.length !== 3 || q.some((v) => typeof v !== "number"))) p("route.line must be [[lat, lon, eleM], ...] with 2+ points");
        else if (distanceKm({ lat: line.at(-1)[0], lon: line.at(-1)[1] }, m) > 0.5) p("route.line should end at the summit");
      }
      if (m.photo != null && !/^https:\/\//.test(m.photo.url ?? "")) p("photo.url must be https");
      const th = m.normalRoute?.typicalHours;
      // Plain notes ("Closed to climbing") are fine: those peaks just drop out under a time limit.
      // A time the filter can't read is not.
      if (th != null && /\d|day|week|hour/i.test(String(th)) && maxHoursOf(th) == null) p(`typicalHours not readable: ${th}`);
      for (const mo of m.bestMonths ?? []) if (!MONTHS.has(String(mo).slice(0, 3).toLowerCase())) p(`bad month ${mo}`);
    }
    assert.deepEqual(problems, []);
  });
}

// checkedOn: the date the owner marked a peak "Looks right" in review mode (scripts/import-checks.js).
const isDay = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;
for (const f of files) {
  test(`${f}: checkedOn is a valid date`, () => {
    const bad = (JSON.parse(readFileSync(new URL(f, dir), "utf8")) as { id: string; checkedOn?: unknown }[])
      .filter((m) => m.checkedOn !== undefined && !isDay(m.checkedOn))
      .map((m) => `${m.id}: ${JSON.stringify(m.checkedOn)}`);
    assert.deepEqual(bad.slice(0, 10), []);
  });
}

// Split countries (countries.json "split": true): the light file must carry what the map needs and point
// at details files that hold every peak's full record.
const countries = JSON.parse(readFileSync(new URL("../../data/countries.json", dir), "utf8")) as { iso: string; split?: boolean }[];
for (const c of countries.filter((x) => x.split)) {
  test(`${c.iso}: split files are complete`, () => {
    const lite = JSON.parse(readFileSync(new URL(`${c.iso}.lite.json`, dir), "utf8"));
    const chunks = new Map<number, Record<string, unknown>>();
    const problems: string[] = [];
    for (const m of lite) {
      const p = (msg: string) => problems.length < 10 && problems.push(`${m.id}: ${msg}`);
      for (const k of ["id", "name", "lat", "lon", "heightM"]) if (m[k] == null) p(`lite row has no ${k}`);
      if (!Number.isInteger(m.detail)) {
        p("no detail chunk number");
        continue;
      }
      if (!chunks.has(m.detail)) chunks.set(m.detail, JSON.parse(readFileSync(new URL(`${c.iso}.details-${m.detail}.json`, dir), "utf8")));
      const full = chunks.get(m.detail)![m.id] as { normalRoute?: Record<string, unknown> } | undefined;
      if (!full) p(`not in ${c.iso}.details-${m.detail}.json`);
      if (full && ((full as { checkedOn?: string }).checkedOn ?? null) !== (m.checkedOn ?? null)) p("lite checkedOn differs from the full record");
      const fp = (full as { photo?: { url: string; thumb: string } } | undefined)?.photo;
      if (full && (fp?.url ?? null) !== (m.photo?.url ?? null)) p("lite photo.url differs from the full record");
      if (full && (fp?.thumb ?? null) !== (m.photo?.thumb ?? null)) p("lite photo.thumb differs from the full record");
      // The Climb and Distance filters run on the light rows, so they must match the full record.
      for (const k of ["typicalHours", "ascentM", "distanceKm"]) {
        if (!m.normalRoute || !(k in m.normalRoute)) p(`lite row has no normalRoute.${k}`);
        else if (full && (full.normalRoute?.[k] ?? null) !== (m.normalRoute[k] ?? null) && k !== "typicalHours") p(`lite normalRoute.${k} differs from the full record`);
      }
    }
    assert.deepEqual(problems, []);
  });
}

// index.v2.json: the compact search index. Same peaks as index.json, in columns, with a region lookup.
test("index.v2.json matches index.json", { skip: !existsSync(new URL("index.v2.json", dir)) && "no index.v2.json" }, () => {
  const v2 = JSON.parse(readFileSync(new URL("index.v2.json", dir), "utf8"));
  const v1 = JSON.parse(readFileSync(new URL("index.json", dir), "utf8")) as Record<string, any>[];
  assert.equal(v2.v, 2);
  assert.deepEqual(v2.cols, ["id", "name", "region", "iso", "heightM", "heightFt", "difficulty", "thumb"]);
  assert.equal(v2.rows.length, v1.length);
  const problems: string[] = [];
  v2.rows.forEach((r: unknown[], i: number) => {
    const p = (msg: string) => problems.length < 10 && problems.push(`${r[0]}: ${msg}`);
    const o = v1[i];
    if (r.length !== 8) p(`row has ${r.length} values, not 8`);
    if (!Number.isInteger(r[2]) || v2.regions[r[2] as number] === undefined) p("region is not an index into regions");
    else if (v2.regions[r[2] as number] !== (o.region ?? "")) p("region differs from index.json");
    if (r[0] !== o.id || r[1] !== o.name || r[3] !== o.iso || r[4] !== o.heightM || r[6] !== (o.difficulty ?? null)) p("differs from index.json");
    if (r[7] !== (o.photo?.thumb ?? null)) p("thumb differs from index.json");
    if (r[7] !== null && !String(r[7]).startsWith("https://")) p("thumb is not https");
  });
  assert.deepEqual(problems, []);
});
