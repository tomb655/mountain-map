// Unit tests for the parts of the front end that don't need a browser. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHash, buildHash, routeFromPath } from "../src/router.ts";
import { esc, normalise, distanceKm, maxHoursOf, searchRank, nearlySame } from "../src/util.ts";
import { areaOf, AREA_ORDER } from "../src/continents.ts";
import { icsFor } from "../src/ics.ts";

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

test("gpx: a waypoint per summit, a track where there's a route line, text escaped", async () => {
  const { gpxFor } = await import("../src/gpx.ts");
  const base = { heightM: 4164.2, heightFt: 13661, difficulty: "technical", normalRoute: { typicalHours: "4-5" } };
  const a = { ...base, id: "CH-1", name: "Breithorn & <West>", lat: 45.941013, lon: 7.747732, route: { line: [[45.93, 7.72, 3820], [45.941013, 7.747732, 4164]] } };
  const b = { ...base, id: "CH-2", name: "Pollux", lat: 45.92, lon: 7.77 };
  const xml = gpxFor("Trip", [a, b] as never, (m) => `https://example.org/p/${m.id}/`);
  assert.equal((xml.match(/<wpt /g) ?? []).length, 2);
  assert.match(xml, /<name>1\. Breithorn &amp; &lt;West&gt;<\/name>/);
  assert.match(xml, /<ele>4164<\/ele>/);
  assert.match(xml, /Technical, Normal route 4-5 hours/);
  assert.equal((xml.match(/<trk>/g) ?? []).length, 1);
  assert.match(xml, /<trkpt lat="45.93" lon="7.72"><ele>3820<\/ele><\/trkpt>/);
});

test("thumbUrl: a Commons file becomes a 500px thumbnail; anything else is left alone", async () => {
  const { thumbUrl } = await import("../src/util.ts");
  const full = "https://upload.wikimedia.org/wikipedia/commons/e/e1/Montvallier_i_Port_d%27Aul%C3%A0_Extracted_02.jpg";
  assert.equal(thumbUrl({ url: full, thumb: full }), "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e1/Montvallier_i_Port_d%27Aul%C3%A0_Extracted_02.jpg/500px-Montvallier_i_Port_d%27Aul%C3%A0_Extracted_02.jpg");
  const already = "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e1/X.jpg/320px-X.jpg";
  assert.equal(thumbUrl({ url: full, thumb: already }), already);
  assert.equal(thumbUrl({ url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Map.svg" }), "https://upload.wikimedia.org/wikipedia/commons/a/ab/Map.svg");
});

test("route map zoom: a short route zooms in, a long one out", async () => {
  const { fitZoom } = await import("../src/routemap.ts");
  assert.equal(fitZoom([[45.93, 7.72, 3800], [45.941, 7.7477, 4164]]), 14);
  assert.ok(fitZoom([[57.0, -3.9, 400], [57.08, -3.73, 1296]]) < 13);
});

test("offline tiles: cover the route at walking zooms, capped", async () => {
  const { tilesFor } = await import("../src/offline.ts");
  const peak = { id: "GB-519", lat: 57.078, lon: -3.728, route: { line: [[57.15, -3.67, 433], [57.078, -3.728, 1296]] } };
  const all = tilesFor([peak] as never);
  assert.ok(all.length > 20 && all.length <= 400, String(all.length));
  assert.ok(all.every((u) => /^https:\/\/[abc]\.tile\.opentopomap\.org\/1[0-5]\/\d+\/\d+\.png$/.test(u)));
  const small = tilesFor([peak] as never, 30);
  assert.ok(small.length <= 30 && small.some((u) => /\/10\//.test(u)), "drops the highest zooms first");
});

test("daylight: sunset and start-by times", async () => {
  const { sunTimes, startByText, zoneFor } = await import("../src/daylight.ts");
  // Ben Nevis on 21 June: sunset about 22:15 BST (21:15 UTC).
  const s = sunTimes(56.797, -5.004, new Date("2026-06-21T12:00:00Z"));
  assert.ok("set" in s);
  const setUtc = (s as { set: Date }).set;
  assert.ok(Math.abs(setUtc.getUTCHours() * 60 + setUtc.getUTCMinutes() - (21 * 60 + 15)) < 6, setUtc.toISOString());
  const m = { id: "GB-278", lat: 56.797, lon: -5.004, normalRoute: { typicalHours: "7-9" } };
  assert.match(startByText(m as never, new Date("2026-06-21T12:00:00Z"))!, /^12:1\d to be down an hour before sunset \(22:1\d\)$/);
  // Northern Norway at midsummer: the sun doesn't set.
  assert.deepEqual(sunTimes(69.6, 19.0, new Date("2026-06-21T12:00:00Z")), { polar: "day" });
  assert.equal(zoneFor({ id: "ES-1", lon: -16.6 }), "Atlantic/Canary");
  assert.equal(startByText({ ...m, normalRoute: { typicalHours: "2 days" } } as never), null);
});

test("photo thumbnails at Commons' standard widths, from originals or thumbnails", async () => {
  const { thumbUrl } = await import("../src/util.ts");
  const orig = "https://upload.wikimedia.org/wikipedia/commons/8/89/Braeriach.jpg";
  assert.equal(thumbUrl({ url: orig }, 120), "https://upload.wikimedia.org/wikipedia/commons/thumb/8/89/Braeriach.jpg/120px-Braeriach.jpg");
  const thumb = "https://upload.wikimedia.org/wikipedia/commons/thumb/8/89/Braeriach.jpg/500px-Braeriach.jpg";
  assert.equal(thumbUrl({ url: "https://example.org/x.jpg", thumb }, 120), thumb.replace("500px", "120px"));
});

test("near me: the country you're in, or the nearest with data", async () => {
  const { countryFor } = await import("../src/nearme.ts");
  const sq = (iso: string, x0: number, y0: number) => ({ type: "Feature", properties: { iso }, geometry: { type: "Polygon", coordinates: [[[x0, y0], [x0 + 1, y0], [x0 + 1, y0 + 1], [x0, y0 + 1], [x0, y0]]] } });
  const f = [sq("AA", 0, 0), sq("BB", 5, 0), sq("CC", 10, 0)] as never;
  const has = (iso: string) => iso !== "CC";
  assert.deepEqual(countryFor({ lat: 0.5, lon: 5.5 }, f, has), { iso: "BB", inside: true });
  assert.deepEqual(countryFor({ lat: 0.5, lon: 10.5 }, f, has), { iso: "BB", inside: false });
  assert.deepEqual(countryFor({ lat: 0.5, lon: 2 }, f, has), { iso: "AA", inside: false });
});

test("daylight: every country with peaks has a time zone", async () => {
  const { zoneFor } = await import("../src/daylight.ts");
  const { readFileSync } = await import("node:fs");
  const c = JSON.parse(readFileSync(new URL("../data/countries.json", import.meta.url), "utf8"));
  const missing = (Array.isArray(c) ? c : c.countries).filter((x: { iso: string; peakCount?: number }) => x.peakCount && !zoneFor({ id: `${x.iso}-1`, lon: 0 })).map((x: { iso: string }) => x.iso);
  assert.deepEqual(missing, []);
});

test("country rule: a ruleLabel from the data replaces the single height", async () => {
  const { ruleText } = await import("../src/util.ts");
  assert.equal(ruleText({ minHeightFt: 3000, minHeightM: null, minProminenceM: null }), "3,000 ft+");
  assert.equal(ruleText({ minHeightFt: null, minHeightM: 2000, minProminenceM: 100 }), "2,000 m+, 100 m prominence");
  assert.equal(ruleText({ minHeightFt: 3000, minHeightM: null, minProminenceM: null, ruleLabel: "3,000 ft+ (England 800 m+)" }), "3,000 ft+ (England 800 m+)");
});

test("search index: reads the compact format and the original one", async () => {
  const { readIndex } = await import("../src/util.ts");
  const v2 = {
    v: 2,
    cols: ["id", "name", "region", "iso", "heightM", "heightFt", "difficulty", "thumb"],
    regions: ["Cairngorms"],
    rows: [
      ["GB-519", "Braeriach", 0, "GB", 1296, 4250, "challenging", "https://upload.wikimedia.org/x/500px-B.jpg"],
      ["GB-9", "Nameless", null, "GB", 900, null, null, null],
      [null, "broken", 0, "GB", 1, 1, null, null],
    ],
  };
  const rows = readIndex(v2);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { id: "GB-519", name: "Braeriach", iso: "GB", heightM: 1296, region: "Cairngorms", heightFt: 4250, difficulty: "challenging", photo: { url: "https://upload.wikimedia.org/x/500px-B.jpg", thumb: "https://upload.wikimedia.org/x/500px-B.jpg" } });
  assert.equal(rows[1].region, undefined);
  assert.equal(readIndex([{ id: "A-1", name: "A", iso: "A", heightM: 1 }, { name: "no id" }]).length, 1);
  assert.deepEqual(readIndex({ v: 3 }), []);
});

test("normalise spells out letters that have no accent to strip", () => {
  assert.equal(normalise("Großglockner"), "grossglockner");
  assert.equal(normalise("Snøhetta"), "snohetta");
  assert.equal(normalise("Łomnica"), "lomnica");
});

test("searchRank: starts, words in any order, inside, and one wrong letter", () => {
  const n = (s: string) => normalise(s);
  assert.equal(searchRank(n("Ben Nevis [Beinn Nibheis]"), n("ben")), 0);
  assert.equal(searchRank(n("Ben Nevis [Beinn Nibheis]"), n("nevis")), 1);
  assert.equal(searchRank(n("Ben Nevis [Beinn Nibheis]"), n("nevis ben")), 2);
  assert.equal(searchRank(n("Matterhorn"), n("terho")), 3);
  assert.equal(searchRank(n("Matterhorn"), n("materhorn")), 4);
  assert.equal(searchRank(n("Zugspitze"), n("zugsptize")), 4);
  assert.equal(searchRank(n("Großglockner"), n("grossglockner")), 0);
  assert.equal(searchRank(n("Matterhorn"), n("mont blanc")), null);
  assert.equal(searchRank(n("Ben Lomond"), n("bem")), null); // short words must match exactly
});

test("nearlySame allows one added, dropped, changed or swapped letter", () => {
  assert.ok(nearlySame("nevis", "nevis"));
  assert.ok(nearlySame("nevis", "nevs"));
  assert.ok(nearlySame("nevis", "neviss"));
  assert.ok(nearlySame("nevis", "nevus"));
  assert.ok(nearlySame("nevis", "nveis"));
  assert.ok(!nearlySame("nevis", "nvsie"));
});

test("ics: one all-day event per dated peak, escaped and folded", () => {
  const out = icsFor(
    [
      { id: "GB-278", name: "Ben Nevis; the Ben, Scotland", heightM: 1345, day: "2027-07-01", hours: "7-9 hours", url: "https://example.org/p/GB-278/" },
      { id: "GB-518", name: "Ben Macdui", heightM: 1309.4, day: "2027-12-31", url: "https://example.org/p/GB-518/" },
    ],
    new Date("2027-01-02T10:00:00.000Z"),
  );
  assert.ok(out.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(out.endsWith("END:VCALENDAR\r\n"));
  assert.equal(out.match(/BEGIN:VEVENT/g)?.length, 2);
  assert.ok(out.includes("DTSTART;VALUE=DATE:20270701\r\nDTEND;VALUE=DATE:20270702"));
  // Across the year end.
  assert.ok(out.includes("DTSTART;VALUE=DATE:20271231\r\nDTEND;VALUE=DATE:20280101"));
  assert.ok(out.includes("SUMMARY:Ben Nevis\\; the Ben\\, Scotland (1345 m)"));
  assert.ok(out.includes("DTSTAMP:20270102T100000Z"));
  assert.ok(out.includes("UID:GB-278-20270701@mountain-map"));
  for (const line of out.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
});
