// Checks the published data still has the shape the front end relies on. It reads public/data only;
// the data build's own checks are in scripts/validate.js. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { maxHoursOf } from "../src/util.ts";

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
      const th = m.normalRoute?.typicalHours;
      // Plain notes ("Closed to climbing") are fine: those peaks just drop out under a time limit.
      // A time the filter can't read is not.
      if (th != null && /\d|day|week|hour/i.test(String(th)) && maxHoursOf(th) == null) p(`typicalHours not readable: ${th}`);
      for (const mo of m.bestMonths ?? []) if (!MONTHS.has(String(mo).slice(0, 3).toLowerCase())) p(`bad month ${mo}`);
    }
    assert.deepEqual(problems, []);
  });
}
