// Unit tests for the parts of the front end that don't need a browser. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHash, buildHash, routeFromPath } from "../src/router.ts";
import { esc, normalise, distanceKm, maxHoursOf } from "../src/util.ts";
import { areaOf, AREA_ORDER } from "../src/continents.ts";

test("router: parses country, peak and filters", () => {
  const r = parseHash("#/ch/CH-osm414760065?d=easy,moderate&min=2500");
  assert.equal(r.iso, "CH");
  assert.equal(r.peakId, "CH-osm414760065");
  assert.equal(r.params.get("d"), "easy,moderate");
  assert.equal(r.params.get("min"), "2500");
});

test("router: empty and world hashes", () => {
  for (const h of ["", "#", "#/"]) {
    const r = parseHash(h);
    assert.equal(r.iso, null);
    assert.equal(r.peakId, null);
  }
});

test("router: build and parse round-trip", () => {
  const params = new URLSearchParams({ hours: "5", month: "jul" });
  const hash = buildHash({ iso: "AT", peakId: "AT-osm1", params });
  const back = parseHash(hash);
  assert.equal(back.iso, "AT");
  assert.equal(back.peakId, "AT-osm1");
  assert.equal(back.params.get("hours"), "5");
  assert.equal(back.params.get("month"), "jul");
});

test("esc escapes HTML", () => {
  assert.equal(esc(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  assert.equal(esc(null), "");
});

test("normalise strips accents and case", () => {
  assert.equal(normalise("Piz Bernina"), normalise("piz bernina"));
  assert.equal(normalise("Mönch"), normalise("monch"));
});

test("distanceKm: Matterhorn to Dufourspitze is about 16 km", () => {
  const d = distanceKm({ lat: 45.9763, lon: 7.6586 }, { lat: 45.9369, lon: 7.8668 });
  assert.ok(d > 15 && d < 17.5, `got ${d}`);
  assert.equal(distanceKm({ lat: 1, lon: 1 }, { lat: 1, lon: 1 }), 0);
});

test("maxHoursOf reads the typical-time formats in the data", () => {
  assert.equal(maxHoursOf("4.5-6"), 6);
  assert.equal(maxHoursOf("1.5"), 1.5);
  assert.equal(maxHoursOf("2 days (hut night)"), 48);
  assert.equal(maxHoursOf("a long day"), 24);
  assert.equal(maxHoursOf("Expedition of about a week"), 168);
  assert.equal(maxHoursOf("Closed to climbing"), null);
  assert.equal(maxHoursOf(""), null);
  assert.equal(maxHoursOf(null), null);
  assert.equal(maxHoursOf(undefined), null);
  assert.equal(maxHoursOf(3), 3);
});

test("areaOf: continent table, override, and fallback", () => {
  assert.equal(areaOf("CH"), "Europe");
  assert.equal(areaOf("NP"), "Asia");
  assert.equal(areaOf("KE"), "Africa");
  assert.equal(areaOf("CH", "Alps"), "Alps");
  assert.equal(areaOf("ZZ"), "Other", "unknown codes go under Other, sorted last");
  assert.ok(!AREA_ORDER.includes("Other"));
});

test("router: peak and country pages become routes", () => {
  const peak = routeFromPath("/p/CH-osm365064161/");
  assert.equal(peak?.iso, "CH");
  assert.equal(peak?.peakId, "CH-osm365064161");
  assert.equal(routeFromPath("/p/GB-278/index.html")?.peakId, "GB-278");
  const country = routeFromPath("/c/it/");
  assert.equal(country?.iso, "IT");
  assert.equal(country?.peakId, null);
  assert.equal(routeFromPath("/"), null);
  assert.equal(routeFromPath("/about.html"), null);
});
