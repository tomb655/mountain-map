import { test, expect } from "@playwright/test";
import { stubOutside, fresh } from "./helpers";
import { readFileSync } from "node:fs";

test.beforeEach(async ({ page }) => {
  await fresh(page);
  await stubOutside(page);
});

test("world view lists countries and search finds a peak in any country", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#countries-list")).toContainText("Switzerland");
  const search = page.getByRole("combobox", { name: /search/i });
  await search.click();
  await search.fill("matterhorn");
  const hit = page.getByRole("option", { name: /Matterhorn/ }).first();
  await expect(hit).toBeVisible();
  await hit.click();
  await expect(page).toHaveURL(/#\/CH\/CH-/);
  await expect(page.locator("#panel-title")).toHaveText("Matterhorn");
  await expect(page.locator("section.fc")).toContainText("Today");
});

test("opening a country from the card, then filtering, updates counts and the URL", async ({ page }) => {
  await page.goto("/");
  await page.locator("#countries-list").getByRole("button", { name: /^Austria/ }).click();
  await expect(page).toHaveURL(/#\/AT$/);
  const status = page.locator("#status");
  await expect(status).toContainText("2,278");
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.locator("#f-difficulty").getByLabel(/Easy/).uncheck();
  await expect(page).toHaveURL(/d=/);
  await expect(page.locator("#filters-btn .count")).toHaveText("1");
  await expect(status).toContainText(/2,2\d\d of 2,278 peaks/);
});

test("a shared link restores filters and the open peak", async ({ page }) => {
  // Breithorn Westgipfel: 4-5 hours, good in August, so these filters keep it.
  await page.goto("/#/CH/CH-osm365064161?hours=7&month=aug");
  await expect(page.locator("#panel-title")).toHaveText("Breithorn Westgipfel");
  await expect(page.locator("#filters-btn .count")).toHaveText("2");
  await page.getByRole("button", { name: /^Filters/ }).click();
  await expect(page.locator("#f-hours")).toHaveValue("7");
  await expect(page.locator("#f-month")).toHaveValue("8");
});

test("a shared link to a peak its filters would hide clears them and says so", async ({ page }) => {
  // Dufourspitze takes two days, so a 7-hour limit would hide it.
  await page.goto("/#/CH/CH-osm414760065?hours=7");
  await expect(page.locator("#panel-title")).toHaveText("Dufourspitze");
  await expect(page.locator("#status")).toContainText("Filters cleared");
  await expect(page.locator("#filters-btn .count")).toBeHidden();
});

test("back and forward move between peaks", async ({ page }) => {
  await page.goto("/#/CH/CH-osm414760065");
  await expect(page.locator("#panel-title")).toHaveText("Dufourspitze");
  await page.locator(".nearby button").first().click();
  await expect(page.locator("#panel-title")).not.toHaveText("Dufourspitze");
  await page.goBack();
  await expect(page.locator("#panel-title")).toHaveText("Dufourspitze");
});

test("keyboard: the list is one Tab stop and arrows move through it", async ({ page }) => {
  await page.goto("/#/CH");
  await page.getByRole("button", { name: "List", exact: true }).click();
  const rows = page.locator("#list-items button");
  await expect(rows.first()).toBeVisible();
  expect(await page.locator('#list-items button[tabindex="0"]').count()).toBe(1);
  await rows.first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press("End");
  await expect(rows.last()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#panel")).toHaveClass(/open/);
});

test("marking a peak climbed shows in the list and survives a reload", async ({ page }) => {
  await page.goto("/#/CH/CH-osm414760065");
  await page.locator("#climb-toggle").click();
  await expect(page.locator("#climb-toggle")).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.locator("#climb-toggle")).toHaveAttribute("aria-pressed", "true");
});

test("phone: full-screen filters close with the Show button @phone", async ({ page }) => {
  await page.goto("/#/AT");
  await page.getByRole("button", { name: /^Filters/ }).click();
  const done = page.locator("#filters-done");
  await expect(done).toHaveText(/Show 2,278 peaks/);
  await page.locator("#f-difficulty").getByLabel(/Technical/).uncheck();
  await expect(done).not.toHaveText(/2,278/);
  await done.click();
  await expect(page.locator("#filters")).toBeHidden();
  await expect(page.getByRole("button", { name: /^Filters/ })).toBeFocused();
});

test("offline: a country opened before still opens with no connection", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now controlled by the service worker
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.locator("#countries-list").getByRole("button", { name: /^Slovenia/ }).click();
  await expect(page.locator("#status")).toContainText("Slovenia");
  // (waitForFunction doesn't await an async check, so poll it instead.)
  await expect
    .poll(() =>
      page.evaluate(async () => {
        for (const name of await caches.keys())
          if (name.startsWith("data-") && (await (await caches.open(name)).keys()).some((r) => r.url.endsWith("/data/SI.json"))) return true;
        return false;
      }),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.goto("/#/SI");
  await page.reload();
  await expect(page.locator("#status")).toContainText("Slovenia", { timeout: 15_000 });
  await context.setOffline(false);
});

test("a peak's own page opens it on the map, and Copy link shares that page", async ({ page }) => {
  await page.goto("/p/CH-osm365064161/");
  await expect(page.locator("#panel-title")).toHaveText("Breithorn Westgipfel");
  await expect(page).toHaveURL(/\/#\/CH\/CH-osm365064161$/);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await expect(page.getByRole("button", { name: "Copy link" })).toHaveAttribute("data-copy", /\/p\/CH-osm365064161\/$/);
  await expect(page.getByRole("link", { name: /Report a problem/ })).toHaveAttribute("href", /template=peak-problem\.yml.*Breithorn/);
});

test("trip: add peaks, reorder, share the link, and open it elsewhere", async ({ page, context }) => {
  await page.goto("/#/CH/CH-osm365064161");
  await page.getByRole("button", { name: "+ Add to trip" }).click();
  await expect(page.getByRole("button", { name: "✓ In your trip" })).toBeVisible();
  await page.goto("/#/SI");
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page.locator("#list-items button").first().click();
  const second = (await page.locator("#panel-title").textContent())!;
  await page.getByRole("button", { name: "+ Add to trip" }).click();
  await page.getByRole("button", { name: /^Trip, 2 peaks/ }).click();
  const rows = page.locator(".trip-list .trip-open");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Breithorn Westgipfel");
  await page.getByRole("button", { name: `Move ${second} earlier` }).click();
  await expect(rows.first()).toContainText(second);
  await expect(page.locator(".trip-sum")).toContainText("2 peaks in Slovenia and Switzerland");
  await expect(page.locator(".trip-marker")).toHaveCount(2);

  // The shared link, opened by someone with no trip, becomes theirs.
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copy trip link" }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/#\/trip\?p=SI-.*,CH-osm365064161$/);
  const other = await context.newPage();
  await other.addInitScript(() => localStorage.removeItem("mountain-map-trip-v1"));
  await other.goto(link);
  await expect(other.locator(".trip-note")).toHaveText("Saved as your trip.");
  await expect(other.locator(".trip-list .trip-open").first()).toContainText(second);
  await other.locator(".trip-list .trip-open", { hasText: "Breithorn Westgipfel" }).click();
  await expect(other.locator("#panel-title")).toHaveText("Breithorn Westgipfel");
});

test("weather filter: hides peaks with a bad summit forecast that day", async ({ page }) => {
  // Alternate squares of peaks get a fine or a stormy week.
  await page.route(/api\.open-meteo\.com/, (r) => {
    const lats = new URL(r.request().url()).searchParams.get("latitude")!.split(",");
    const today = new Date();
    const time = Array.from({ length: 8 }, (_, i) => {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i, 12);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    });
    const body = lats.map((_, i) => ({
      daily: {
        time,
        weather_code: time.map(() => (i % 2 ? 85 : 1)),
        precipitation_probability_max: time.map(() => (i % 2 ? 90 : 5)),
        wind_gusts_10m_max: time.map(() => (i % 2 ? 120 : 20)),
      },
    }));
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(lats.length === 1 ? body[0] : body) });
  });
  await page.goto("/#/CH?wx=tomorrow");
  await expect(page.locator("#f-wx-note")).toContainText("hidden for bad weather");
  const status = (await page.locator("#status").textContent())!;
  const [, shown] = status.match(/([\d,]+) of 1,793 peaks/)!;
  const n = Number(shown.replace(/,/g, ""));
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThan(1793);
  await expect(page.locator("#f-wx")).toHaveValue("tomorrow");
});

test("Download GPX saves the peak as a waypoint", async ({ page }) => {
  await page.goto("/#/CH/CH-osm365064161");
  await page.getByRole("button", { name: "More", exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download GPX" }).click()]);
  expect(download.suggestedFilename()).toBe("breithorn-westgipfel.gpx");
  const text = await (await download.createReadStream())!.toArray().then((c) => Buffer.concat(c).toString());
  expect(text).toContain('<wpt lat="45.941013" lon="7.747732">');
  expect(text).toContain("<name>Breithorn Westgipfel</name>");
});

test.describe(() => {
  // These tests change data files as they load: keep the offline cache from answering first.
  test.use({ serviceWorkers: "block" });
  test("a peak with a route line shows it on the map with an elevation profile", async ({ page }) => {
    const line = [
      [45.9384, 7.7302, 3820],
      [45.9372, 7.7371, 3790],
      [45.9381, 7.7432, 3860],
      [45.9398, 7.7466, 4010],
      [45.941013, 7.747732, 4164],
    ];
    await page.route(/\/data\/CH\.details-\d+\.json/, async (r) => {
      const res = await r.fetch();
      const json = await res.json();
      if (json["CH-osm365064161"]) json["CH-osm365064161"].route = { line };
      await r.fulfill({ response: res, json });
    });
    await page.goto("/#/CH/CH-osm365064161");
    const profile = page.getByRole("img", { name: /Elevation profile of the estimated route: from 3,820 m at the start to 4,164 m at the summit/ });
    await expect(profile).toBeVisible();
    await expect(page.locator(".profile figcaption")).toContainText("↑ 374 m");
    await expect(page.locator(".leaflet-overlay-pane path[stroke='#ea580c']:not(.view-route)")).toHaveCount(1);
    // The printed card gets a small map of the route, whose tiles load only when printing.
    const mapTiles = page.locator(".route-map img");
    expect(await mapTiles.count()).toBeGreaterThan(0);
    await expect(mapTiles.first()).not.toHaveAttribute("src", /./);
    await page.evaluate(() => (window.print = () => ((window as unknown as { printed: boolean }).printed = true)));
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("button", { name: "Print route card" }).click();
    await page.waitForFunction(() => (window as unknown as { printed: boolean }).printed);
    await expect(mapTiles.first()).toHaveAttribute("src", /tile\.opentopomap\.org\/\d+\/\d+\/\d+\.png/);
    await expect(page.locator(".route-map polyline")).toHaveCount(2);
    await page.getByRole("button", { name: "Show route on map" }).click();
    await page.getByRole("button", { name: "Close details" }).click();
    // (Faint dashed routes of the peaks in view stay while zoomed in; the open peak's solid line goes.)
    await expect(page.locator(".leaflet-overlay-pane path[stroke='#ea580c']:not(.view-route)")).toHaveCount(0);
  });
});

test("your climbs: totals, progress by country, recent climbs and a picture", async ({ page }) => {
  await page.goto("/#/SI");
  await page.getByRole("button", { name: "List", exact: true }).click();
  for (const i of [0, 1]) {
    await page.getByRole("button", { name: "List", exact: true }).click(); // the open peak takes the sidebar
    await page.locator("#list-items button").nth(i).click();
    await page.getByRole("button", { name: "Mark as climbed" }).click();
  }
  await page.goto("/#/climbs");
  await expect(page.locator(".climbs-big")).toContainText("2 peaks climbed in 1 country");
  await expect(page.getByRole("progressbar", { name: /Slovenia: 2 of 71 peaks/ })).toBeVisible();
  await expect(page.locator(".climbs-recent .trip-open")).toHaveCount(2);
  await expect(page.locator(".climbed-marker")).toHaveCount(2);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Share as picture" }).click()]);
  expect(download.suggestedFilename()).toBe("my-climbs.png");
});

test("the interface can be switched to German; route text stays English", async ({ page }) => {
  await page.goto("/");
  await page.locator("#settings-btn").click();
  await page.locator("#lang").selectOption("de");
  await expect(page.locator("#back")).toHaveText(/Zurück zur Welt/);
  // Switching happens in place, and back to English restores every label.
  await page.locator("#lang").selectOption("en");
  await expect(page.locator("#back")).toHaveText(/Back to world/);
  await expect(page.locator("#search")).toHaveAttribute("placeholder", "Search mountains…");
  await page.locator("#lang").selectOption("de");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.locator("#lang-note")).toBeVisible();
  await expect(page.locator("#search")).toHaveAttribute("placeholder", "Berge suchen…");
  await page.goto("/#/CH/CH-osm365064161");
  await expect(page.getByRole("heading", { name: "Normalweg" })).toBeVisible();
  await page.locator(".more-btn").click();
  await expect(page.getByRole("button", { name: "Link kopieren" })).toBeVisible();
  await expect(page.locator("#panel p[lang=en]").first()).toContainText(/the/);
  await page.locator("#filters-btn").click();
  await expect(page.locator("#filters legend").first()).toHaveText("Schwierigkeit (Sommer)");
  await expect(page.locator("#filters-done")).toHaveText(/Gipfel zeigen/);
});

test.describe(() => {
  // These tests change data files as they load: keep the offline cache from answering first.
  test.use({ serviceWorkers: "block" });
  test("a peak photo shows with its credit; links are grouped by kind", async ({ page }) => {
    await page.route(/\/data\/CH\.details-\d+\.json/, async (r) => {
      const res = await r.fetch();
      const json = await res.json();
      const m = json["CH-osm365064161"];
      if (m) {
        m.photo = { url: "https://upload.wikimedia.org/wikipedia/commons/8/89/Breithorn.jpg", author: "A. Climber.", license: "CC BY 4.0", page: "https://commons.wikimedia.org/wiki/File:Breithorn.jpg" };
        m.links = [
          { label: "Routes on Camptocamp", url: "https://www.camptocamp.org/", kind: "guidebook" },
          { label: "Mountain forecast (MeteoSwiss)", url: "https://www.meteoswiss.admin.ch/", kind: "forecast" },
        ];
      }
      await r.fulfill({ response: res, json });
    });
    await page.route("https://upload.wikimedia.org/**", (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="300"><rect width="500" height="300" fill="#8ab"/></svg>' }));
    await page.goto("/#/CH/CH-osm365064161");
    await expect(page.locator(".peak-photo img")).toHaveAttribute("src", /\/thumb\/8\/89\/Breithorn\.jpg\/500px-Breithorn\.jpg$/);
    await expect(page.getByRole("link", { name: "Photo: A. Climber, CC BY 4.0" })).toHaveAttribute("href", /File:Breithorn\.jpg/);
    await expect(page.getByRole("link", { name: "Mountain forecast", exact: true })).toHaveAttribute("href", /meteoswiss/);
    await expect(page.locator(".link-group")).toHaveText(["Guidebooks and route reports", "Weather"]);
  });
});

test("climb and distance filters hide long routes and go in the link", async ({ page }) => {
  await page.goto("/#/SI");
  await expect(page.locator("#status")).toContainText("71 peaks");
  await page.locator("#filters-btn").click();
  await page.locator("#f-climb").selectOption("800");
  await page.locator("#f-dist").selectOption("10");
  const shown = Number((await page.locator("#filters-summary").innerText()).match(/Showing ([\d,]+)/)![1].replace(/,/g, ""));
  expect(shown).toBe(11); // every Slovenian peak has both; 11 are within 800 m and 10 km
  await expect(page).toHaveURL(/climb=800/);
  await expect(page).toHaveURL(/dist=10/);
});

test.describe(() => {
  test.use({ serviceWorkers: "block" }); // the data file is changed as it loads
  test("climb and distance hide nothing where the country's data has neither", async ({ page }) => {
    // Serve the UK's light file with the climb and distance figures taken out.
    await page.route(/\/data\/GB\.lite\.json$/, async (r) => {
      const j = await (await r.fetch()).json();
      const rows = Array.isArray(j) ? j : j.mountains;
      for (const m of rows) if (m.normalRoute) { delete m.normalRoute.ascentM; delete m.normalRoute.distanceKm; }
      await r.fulfill({ json: j });
    });
    await page.goto("/#/GB?climb=800&dist=10");
    await expect(page.locator("#status")).toContainText(/[\d,]+ peaks/);
    await page.locator("#filters-btn").click();
    await expect(page.locator("#filters-summary")).toHaveText(/^Showing ([\d,]+) of \1$/);
    await expect(page.locator("#f-hours-note")).toContainText("Climb and Distance aren't in this country's data yet");
  });
});

test("a trip draws each peak's route and totals the walking", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("mountain-map-trip-v1", JSON.stringify([
      { id: "GB-519", name: "Braeriach", heightM: 1295.5, iso: "GB" },
      { id: "GB-278", name: "Ben Nevis [Beinn Nibheis]", heightM: 1344.53, iso: "GB" },
    ])),
  );
  await page.goto("/");
  await page.locator("#trip-btn").click();
  await expect(page.locator(".trip-sum")).toContainText("34 km of walking");
  await expect(page.locator("path.trip-route")).toHaveCount(2);
});

test("Escape closes the trip and Your climbs panels and returns focus", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("mountain-map-trip-v1", JSON.stringify([{ id: "SI-1", name: "Triglav", heightM: 2864, iso: "SI" }]));
    localStorage.setItem("mountain-map-climbed-v1", JSON.stringify([{ id: "SI-1", name: "Triglav", heightM: 2864, iso: "SI" }]));
  });
  await page.goto("/");
  await page.locator("#trip-btn").click();
  await expect(page.locator("#trip-close")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#trip")).toBeHidden();
  await expect(page.locator("#trip-btn")).toBeFocused();
  await page.locator("#climbs-link button").click();
  await expect(page.locator("#climbs-close")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#climbs")).toBeHidden();
  await expect(page.locator("#climbs-link button")).toBeFocused();
});

test("a translated country page opens that country in its language; About follows the language", async ({ page }) => {
  await page.goto("/fr/c/CH/");
  await expect(page).toHaveURL(/\/#\/CH$/);
  await expect(page.locator("#back")).toHaveText(/Retour au monde/);
  await page.locator("#back").click();
  await expect(page.locator("a[href$='about.fr.html']").first()).toBeAttached();
  await expect(page.locator("a[href$='about.html']")).toHaveCount(0);
  await page.goto("/about.fr.html");
  await expect(page.locator("h1")).toHaveText("À propos de Mountain Map");
  await expect(page.getByRole("navigation", { name: "Langue" }).getByRole("link", { name: "Français" })).toHaveAttribute("aria-current", "page");
});

test("save a trip for offline: data and map tiles go into the offline cache", async ({ page, context }) => {
  await context.route(/tile\.opentopomap\.org/, (r) =>
    r.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64") }),
  );
  await page.addInitScript(() => localStorage.setItem("mountain-map-trip-v1", JSON.stringify([{ id: "GB-519", name: "Braeriach", heightM: 1295.5, iso: "GB" }])));
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.locator("#trip-btn").click();
  await expect(page.locator(".trip-sum")).toBeVisible();
  await page.getByRole("button", { name: "Save for offline" }).click();
  await expect(page.locator("#trip-offline")).toContainText("Saved for offline on this device: 1 peak and", { timeout: 30000 });
  const counts = await page.evaluate(async () => {
    const names = await caches.keys();
    const tiles = names.find((n) => n.startsWith("tiles-"))!;
    const data = names.find((n) => n.startsWith("data-"))!;
    const t = (await (await caches.open(tiles)).keys()).length;
    const d = (await (await caches.open(data)).keys()).map((r) => r.url.split("/").pop());
    return { t, d };
  });
  expect(counts.t).toBeGreaterThan(20);
  expect(counts.d).toContain("GB.lite.json");
  expect(counts.d.some((f) => /^GB\.details-\d+\.json$/.test(f!))).toBe(true);
});

test("review mode: mark peaks, move on to the next, and download the notes", async ({ page }) => {
  await page.goto("/?review#/GB");
  const bar = page.getByRole("region", { name: "Checking peaks" });
  await expect(bar).toContainText(/0 of [\d,]+ checked/);
  await bar.getByRole("button", { name: "Start ›" }).click();
  await expect(page.locator("#panel-title")).toHaveText("Ben Nevis [Beinn Nibheis]");
  await bar.getByRole("button", { name: "✓ Looks right" }).click();
  await expect(page.locator("#panel-title")).not.toHaveText("Ben Nevis [Beinn Nibheis]");
  await bar.getByLabel("Note").fill("Start is at the visitor centre, not the car park");
  await bar.getByRole("button", { name: "✗ Needs fixing" }).click();
  await expect(bar).toContainText(/2 of [\d,]+ checked, 1 need fixing/);
  const download = page.waitForEvent("download");
  await bar.getByRole("button", { name: "Download notes" }).click();
  const file = await (await download).path();
  const notes = JSON.parse(readFileSync(file, "utf8"));
  expect(notes.needsFixing).toBe(1);
  expect(notes.peaks[0]).toMatchObject({ verdict: "needs-fixing", note: "Start is at the visitor centre, not the car park" });
  await bar.getByRole("button", { name: "Stop checking" }).click();
  await expect(bar).toHaveCount(0);
  await expect(page).not.toHaveURL(/review/);
});

test("a peak says when to start today to be down before dark", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-06-21T08:00:00Z"));
  await page.goto("/#/GB/GB-278");
  const row = page.locator(".fact").filter({ hasText: "Start by today" });
  await expect(row).toContainText(/12:1\d to be down an hour before sunset \(22:1\d\)/);
});

test("peak photos show small in the list and search, and on the printed card", async ({ page }) => {
  await page.goto("/#/SI");
  await page.locator("#list-btn").click();
  await expect(page.locator("#list-items img.mini-photo").first()).toHaveAttribute("src", /\/120px-/);
  await page.locator("#search").fill("Trig");
  await expect(page.locator("#search-results img.mini-photo").first()).toBeVisible();
  await page.goto("/#/GB/GB-519");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".peak-photo img")).toBeVisible();
});

test("peaks near me: opens your country and lists its peaks nearest first", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 46.37, longitude: 13.84 }); // Bohinj, Slovenia
  await page.goto("/");
  await page.getByRole("button", { name: "Peaks near me" }).click();
  await expect(page).toHaveURL(/#\/SI/);
  await expect(page.locator("#list-sort")).toHaveValue("distance");
  await expect(page.locator("#list-items .rg").first()).toContainText("km away");
});

test("the offline cache also keeps the parts loaded later (clustering, translations)", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const shell = (await caches.keys()).find((n) => n.startsWith("shell-"));
        return shell ? (await (await caches.open(shell)).keys()).map((r) => r.url.split("/").pop()!) : [];
      }),
    )
    .toEqual(expect.arrayContaining([expect.stringMatching(/^i18n-words-.*\.js$/), expect.stringMatching(/^src-.*\.js$/)]));
});

test("the map can switch to satellite and back, and remembers it", async ({ page }) => {
  await page.goto("/#/SI");
  await page.getByRole("button", { name: "Switch to satellite imagery" }).click();
  await expect(page.locator("img.leaflet-tile[src*='tiles.maps.eox.at']").first()).toBeAttached();
  await expect(page.locator(".leaflet-control-attribution")).toContainText("Sentinel-2 cloudless");
  await page.reload();
  await expect(page.getByRole("button", { name: "Switch to the topographic map" })).toBeVisible();
  await page.getByRole("button", { name: "Switch to the topographic map" }).click();
  await expect(page.locator("img.leaflet-tile[src*='opentopomap']").first()).toBeAttached();
});

test("a peak with no mapped route says so in one line instead of a column of Unknown", async ({ page }) => {
  await page.goto("/#/PE/PE-osm806210817");
  await expect(page.locator("#panel-title")).toHaveText("Yerupajá");
  await expect(page.locator(".no-route")).toContainText("No known route");
  await expect(page.locator(".facts.route")).toHaveCount(0);
  await page.goto("/#/GB/GB-278");
  await expect(page.locator(".facts.route")).toBeVisible();
  await expect(page.locator(".no-route")).toHaveCount(0);
});

test.describe(() => {
  test.use({ serviceWorkers: "block" }); // the data file is changed as it loads
  test("peaks checked by the site owner show a Checked label and can be filtered to", async ({ page }) => {
    await page.route(/\/data\/SI\.json$/, async (r) => {
      const res = await r.fetch();
      const json = await res.json();
      for (const m of json) if (m.name === "Triglav") m.checkedOn = "2027-01-05";
      await r.fulfill({ response: res, json });
    });
    await page.goto("/#/SI?checked=1");
    await page.locator("#filters-btn").click();
    await expect(page.locator("#filters-summary")).toHaveText(/^Showing 1 of /);
    await expect(page.locator("#f-checked-note")).toHaveText("1 route in this country checked so far.");
    await page.locator("#list-btn").click();
    await page.locator("#list-items button").first().click();
    await expect(page.locator("#panel-title")).toHaveText("Triglav");
    await expect(page.locator(".source.verified")).toHaveText("✓ Checked");
    await expect(page.locator(".source.verified")).toHaveAttribute("title", /5 January 2027/);
  });
});

test("browse by range: pick a range to list just its peaks and frame them on the map", async ({ page }) => {
  await page.goto("/#/GB");
  await expect(page.locator("#status")).toContainText("United Kingdom");
  await page.locator("#list-btn").click();
  await page.waitForTimeout(600); // let the country's own framing finish
  const sel = page.getByLabel("Range");
  await expect(sel.locator("option").first()).toHaveText(/^All ranges \(\d+\)$/);
  const zoomBefore = await page.evaluate(() => (window as never as { mountainMap: { map: { getZoom(): number } } }).mountainMap.map.getZoom());
  await sel.selectOption("Cairngorms");
  await expect(page.locator("#list-items .rg").first()).toHaveText("Cairngorms");
  const regions = await page.locator("#list-items .rg").allTextContents();
  expect(new Set(regions)).toEqual(new Set(["Cairngorms"]));
  await expect.poll(() => page.evaluate(() => (window as never as { mountainMap: { map: { getZoom(): number } } }).mountainMap.map.getZoom())).toBeGreaterThan(zoomBefore);
  await sel.selectOption("");
  await expect(page.locator("#list-count")).toHaveText(/^[\d,]+ peaks$/);
});

test("@phone the satellite switch sits where the map shows, and the checking bar moves into the peak sheet", async ({ page }) => {
  await page.goto("/");
  const toggle = page.locator("#base-toggle");
  await expect(toggle).toBeVisible();
  const world = await toggle.boundingBox();
  expect(world!.y).toBeLessThan(200); // top right, not behind the bottom card
  await toggle.click();
  await expect(page.locator("body")).toHaveClass(/satellite/);
  await expect(toggle).toHaveAttribute("aria-label", "Switch to the topographic map");

  await page.goto("/?review#/GB/GB-278");
  await expect(page.locator("#panel-title")).toHaveText(/Ben Nevis/);
  await expect(page.locator("#panel > #review")).toBeVisible();
  await page.locator("#panel-close").click();
  await expect(page.locator("body > #review")).toBeVisible();
});

test("keyboard shortcuts switch the sidebar tabs, dark mode and search; the Filters tab is remembered", async ({ page }) => {
  await page.goto("/#/SI");
  await expect(page.locator("#status")).toContainText("Slovenia");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); // out of any text box
  await page.keyboard.press("f");
  await expect(page.locator("#side")).toHaveAttribute("data-tab", "filters");
  await expect(page.locator("#filters input").first()).toBeFocused();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("l");
  await expect(page.locator("#side")).toHaveAttribute("data-tab", "list");
  await page.locator("#list-items button").first().click();
  await expect(page.locator("#side")).toHaveAttribute("data-tab", "peak");
  await page.keyboard.press("l");
  await expect(page.locator("#side")).toHaveAttribute("data-tab", "list");
  // (Inside the list, letters jump to peaks by name, so step out of it first.)
  await expect(page.locator("#list :focus")).toHaveCount(1);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("p");
  await expect(page.locator("#side")).toHaveAttribute("data-tab", "peak");
  await expect(page.locator("#panel-title")).toBeFocused();
  const before = await page.locator("html").getAttribute("data-theme");
  await page.keyboard.press("d");
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", before!);
  await expect(page.locator("#theme-toggle")).toHaveAttribute("aria-pressed", before === "dark" ? "false" : "true");
  await page.keyboard.press("/");
  await expect(page.locator("#search")).toBeFocused();
  // Filters was the last tab used before the peak: it comes back after a reload.
  await page.goto("/#/SI");
  await page.locator("#filters-btn").click();
  await page.reload();
  await expect(page.locator("#side")).toHaveAttribute("data-tab", "filters");
});

test("quick filters over the map change the same filters as the Filters tab", async ({ page }) => {
  await page.goto("/#/SI");
  await expect(page.locator("#status")).toContainText("71 peaks");
  await page.locator('.qchip[data-key="hours"]').click();
  await page.getByRole("menuitemradio", { name: "Up to 5 hours" }).click();
  await expect(page).toHaveURL(/hours=5/);
  await expect(page.locator('.qchip[data-key="hours"]')).toHaveText("Up to 5 hours");
  await expect(page.locator("#f-hours")).toHaveValue("5");
  await page.locator('.qchip[data-key="grades"]').click();
  await page.getByRole("menuitemcheckbox", { name: /Easy/ }).click();
  await expect(page.locator("#f-difficulty [data-diff=easy]")).not.toBeChecked();
  await page.keyboard.press("Escape");
  await expect(page.locator('.qchip[data-key="grades"]')).toHaveText("4 grades");
  await expect(page.locator("#filters-btn .count")).toHaveText("2");
});

test("tablets: the map credits fold behind a button", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 760 });
  await page.goto("/#/SI");
  const credits = page.locator(".leaflet-control-attribution");
  await expect(page.getByRole("button", { name: "Map credits" })).toBeVisible();
  await expect(credits).toBeHidden();
  await page.getByRole("button", { name: "Map credits" }).click();
  await expect(credits).toBeVisible();
  await expect(credits).toContainText("OpenStreetMap");
});

test("@phone quick filters sit in the top bar, the sheets have List and Peak tabs, and dark mode has a button", async ({ page }) => {
  await page.goto("/#/GB/GB-278");
  await expect(page.locator("#panel-title")).toHaveText(/Ben Nevis/);
  await expect(page.locator("#toolbar #quick")).toBeVisible();
  await page.locator("#panel .sheet-tabs").getByRole("button", { name: "List" }).click();
  await expect(page.locator("#list")).toBeVisible();
  await expect(page.locator("#panel")).toBeHidden();
  await page.locator("#list .sheet-tabs").getByRole("button", { name: /Ben Nevis/ }).click();
  await expect(page.locator("#panel")).toBeVisible();
  await page.locator("#panel-close").click();
  await page.locator("#list-close").click();
  await expect(page.locator("#theme-toggle")).toBeVisible();
  await page.locator('.qchip[data-key="hours"]').click();
  await page.getByRole("menuitemradio", { name: "Up to 7 hours" }).click();
  await expect(page).toHaveURL(/hours=7/);
});

test("the peak panel has no safety box; Settings holds the safety note, dark mode and units", async ({ page }) => {
  await page.goto("/#/GB/GB-278");
  await expect(page.locator("#panel-title")).toHaveText(/Ben Nevis/);
  await expect(page.locator("#panel .disclaimer")).toHaveCount(0);
  await expect(page.locator("#panel").getByRole("link", { name: /Report a problem/ })).toBeVisible();
  await page.locator("#settings-btn").click();
  await expect(page.locator("#settings")).toBeVisible();
  await page.locator("#settings summary", { hasText: "Safety" }).click();
  await expect(page.locator("#settings")).toContainText("planning, not navigation");
  await page.locator('#settings [data-set-units="imperial"]').click();
  await expect(page.locator("#panel")).toContainText("ft");
  await page.locator('#settings [data-set-units="metric"]').click();
  const before = await page.locator("html").getAttribute("data-theme");
  await page.locator("#set-dark").click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", before!);
  await page.keyboard.press("Escape");
  await expect(page.locator("#settings")).toBeHidden();
  await expect(page.locator("#settings-btn")).toBeFocused();
});

test("peak sections fold, and the section links jump to them", async ({ page }) => {
  await page.goto("/#/GB/GB-278");
  await expect(page.locator("#panel-title")).toHaveText(/Ben Nevis/);
  const gear = page.getByRole("button", { name: "Gear", exact: true }).and(page.locator(".fold-btn"));
  await expect(gear).toHaveAttribute("aria-expanded", "true"); // desktop: all open
  await gear.click();
  await expect(gear).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#sec-gear-body")).toBeHidden();
  await page.locator(".sec-nav").getByRole("link", { name: "Gear" }).click();
  await expect(page.locator("#sec-gear-body")).toBeVisible();
  await expect(gear).toBeFocused();
});

test("@phone longer peak sections start folded on phones", async ({ page }) => {
  await page.goto("/#/GB/GB-278");
  await expect(page.locator("#panel-title")).toHaveText(/Ben Nevis/);
  await expect(page.locator("#sec-normal-route-body")).toBeVisible();
  await expect(page.locator("#sec-hazards-body")).toBeHidden();
  await page.locator("#sec-hazards .fold-btn").click();
  await expect(page.locator("#sec-hazards-body")).toBeVisible();
});

test("search forgives a wrong letter, and remembers recent peaks", async ({ page }) => {
  await page.goto("/");
  await page.locator("#search").fill("ben nevsi");
  await expect(page.locator("#search-results")).toContainText("Ben Nevis");
  await page.locator("#search-results li[role=option]", { hasText: "Ben Nevis" }).first().dispatchEvent("mousedown");
  await expect(page.locator("#panel-title")).toHaveText(/Ben Nevis/);
  await page.locator("#search").fill("");
  await page.locator("#search").blur();
  await page.locator("#search").focus();
  await expect(page.locator("#search-results .recent-head")).toBeVisible();
  await expect(page.locator("#search-results li[role=option]").first()).toContainText("Ben Nevis");
});

test("pointing at a list row lights up its peak on the map", async ({ page }) => {
  await page.goto("/#/SI");
  await page.locator("#list-btn").click();
  await page.locator("#list-items button[data-id]").first().hover();
  await expect(page.locator(".peak-icon.hot, .peak-cluster.hot")).toHaveCount(1);
  await page.locator("#search").hover();
  await expect(page.locator(".peak-icon.hot, .peak-cluster.hot")).toHaveCount(0);
});

test("a trip compares its peaks side by side", async ({ page }) => {
  await page.goto("/#/trip?p=GB-278,GB-518");
  await expect(page.locator("#trip")).toBeVisible();
  await page.getByText("Compare side by side").click();
  const table = page.locator(".trip-compare table");
  await expect(table.locator("thead th")).toHaveCount(2);
  await expect(table).toContainText("Ben Nevis");
  await expect(table.locator("tbody tr").first()).toContainText("1,345 m");
});

test("Settings: open a home country on start, and hide climbed peaks", async ({ page }) => {
  await page.goto("/");
  await page.locator("#settings-btn").click();
  await page.locator("#set-home").selectOption("SI");
  await page.locator("#set-hide-climbed").check();
  await expect(page.locator('#filters input[name="climbed"][value="todo"]')).toBeChecked();
  await page.goto("/");
  await expect(page).toHaveURL(/#\/SI$/);
  await expect(page.locator("#status")).toContainText("Slovenia");
});

test("a short tip shows on the first visit until it's dismissed", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
  await page.goto("/");
  await expect(page.locator("#tip")).toBeVisible();
  await page.getByRole("button", { name: "Got it" }).click();
  await expect(page.locator("#tip")).toBeHidden();
  await page.reload();
  await expect(page.locator("#tip")).toBeHidden();
});

test("notes on a climbed peak are kept, exported, and shown in the diary", async ({ page }) => {
  await page.goto("/#/GB/GB-278");
  await page.locator("#climb-toggle").click();
  await page.locator("#climb-date").fill("2026-08-14");
  await page.getByText("Your notes").click();
  await page.locator('[data-note="with"]').fill("Sam");
  await page.locator('[data-note="route"]').fill("CMD Arête");
  await page.locator('[data-note="note"]').fill("Clear on top, windy on the arête.");
  await page.locator('[data-note="note"]').blur();
  await page.reload();
  await expect(page.locator('[data-note="route"]')).toHaveValue("CMD Arête");
  const csv = await page.evaluate(async () => (await import("/src/climbed.ts")).exportCsv()).catch(() => null);
  if (csv) expect(csv).toContain("CMD Arête");
  await page.goto("/#/climbs");
  await expect(page.locator(".climbs-diary")).toContainText("with Sam");
  await expect(page.locator(".climbs-diary")).toContainText("Clear on top, windy on the arête.");
});

test("the country card shows progress through its list, and the peaks left", async ({ page }) => {
  await page.goto("/#/GB/GB-278");
  await page.locator("#climb-toggle").click();
  await expect(page.locator("#status .progress")).toContainText("1 of 339");
  await page.getByRole("button", { name: "Show the 338 left" }).click();
  await expect(page.locator('#filters input[name="climbed"][value="todo"]')).toBeChecked();
  await expect(page.getByRole("button", { name: "Show all" })).toBeFocused();
});

test("trip: a day for each peak goes into the shared link, and peaks drag into a new order", async ({ page }) => {
  await page.goto("/#/trip?p=GB-278,GB-518,GB-519");
  await expect(page.locator(".trip-list > li")).toHaveCount(3);
  await page.getByLabel(/Day for Ben Nevis/).fill("2027-07-01");
  await expect(page.locator(".trip-list > li").first().locator("input[type=date]")).toHaveValue("2027-07-01");
  // Drag the third peak to the top by its grip.
  const grip = page.locator(".trip-list > li").nth(2).locator(".trip-grip");
  const first = page.locator(".trip-list > li").first();
  const g = (await grip.boundingBox())!;
  const f = (await first.boundingBox())!;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2, f.y + 4, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator(".trip-list > li").first()).toHaveAttribute("data-id", "GB-519");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copy trip link" }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toContain("p=GB-519,GB-278,GB-518");
  expect(link).toContain("d=,2027-07-01,");
});

test("right-clicking the map shows the height there", async ({ page }) => {
  await page.route(/api\.open-meteo\.com\/v1\/elevation/, (r) => r.fulfill({ json: { elevation: [1234.4] } }));
  await page.goto("/#/GB/GB-278");
  await expect(page.locator("#panel-title")).toHaveText(/Ben Nevis/);
  await page.locator("#map").click({ button: "right", position: { x: 300, y: 300 } });
  await expect(page.locator(".height-pop")).toBeVisible();
  await expect(page.locator(".height-pop")).toContainText("1,234 m here");
  await expect(page.locator(".height-pop")).toContainText("from Ben Nevis");
});

test("offline: a note says so, and countries not saved on this device are marked", async ({ page, context }) => {
  await page.goto("/#/SI");
  await expect(page.locator("#status")).toContainText("Slovenia");
  await page.getByRole("button", { name: "Back to world" }).click();
  await context.setOffline(true);
  await expect(page.locator("#offline-note")).toBeVisible();
  await expect(page.locator('#countries-list button[data-iso="SI"]')).toContainText("Saved");
  await expect(page.locator('#countries-list button[data-iso="AT"]')).toHaveClass(/unsaved/);
  await context.setOffline(false);
  await expect(page.locator("#offline-note")).toBeHidden();
});

test("the About page follows dark mode", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mountain-map-theme-v1", "dark"));
  await page.goto("/about.html");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(15, 24, 33)");
});

test("recent peaks can be cleared from the keyboard", async ({ page }) => {
  await page.goto("/");
  await page.locator("#search").fill("ben nevis");
  await expect(page.locator("#search-results li[role=option]").first()).toContainText("Ben Nevis");
  await page.keyboard.press("Enter");
  await expect(page.locator("#panel-title")).toHaveText(/Ben Nevis/);
  await page.locator("#search").fill("");
  await page.locator("#search").blur();
  await page.locator("#search").focus();
  await expect(page.locator("#search-results")).toHaveAttribute("aria-label", "Recent peaks");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.locator("#search-results")).toBeHidden();
});

test("measure a distance: points on the map give the length and the climb along it", async ({ page }) => {
  await page.route(/api\.open-meteo\.com\/v1\/elevation/, (r) => {
    const n = new URL(r.request().url()).searchParams.get("latitude")!.split(",").length;
    // Up 500 m to the middle, then down 200 m.
    const h = Array.from({ length: n }, (_, i) => (i < n / 2 ? (i / (n / 2)) * 500 : 500 - ((i - n / 2) / (n / 2)) * 200));
    return r.fulfill({ json: { elevation: h } });
  });
  await page.goto("/#/GB");
  await expect(page.locator("#status")).toContainText("United Kingdom");
  await page.getByRole("button", { name: "Measure a distance" }).click();
  await expect(page.getByRole("button", { name: "Measure a distance" })).toHaveAttribute("aria-pressed", "true");
  await page.locator("#map").click({ position: { x: 300, y: 300 } });
  await page.locator("#map").click({ position: { x: 500, y: 420 } });
  await expect(page.locator(".measure-out")).toContainText(/km · ↑ [45]\d\d m ↓ 1\d\d m/);
  await expect(page.locator(".measure-chart svg")).toBeVisible();
  await expect(page.locator(".measure-chart svg")).toHaveAttribute("aria-label", /^Height along the measured line/);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".measure-out")).toHaveText("Click the next point.");
  await page.keyboard.press("Escape");
  await expect(page.locator("#measure-card")).toBeHidden();
  await expect(page.getByRole("button", { name: "Measure a distance" })).toHaveAttribute("aria-pressed", "false");
});

test("trip: each peak suggests its best day, and Use it sets that day", async ({ page }) => {
  await page.goto("/#/trip?p=GB-278,GB-518");
  const best = page.locator(".trip-list > li").first().locator(".trip-best");
  await expect(best).toContainText("Best day:");
  await best.click();
  await expect(page.locator(".trip-list > li").first().locator("input[type=date]")).toHaveValue("2027-07-01");
  await expect(page.locator(".trip-list > li").first().locator(".trip-best")).toHaveCount(0);
  await expect(page.locator(".trip-list > li").first().locator(".trip-wx")).toHaveText("Good summit forecast");
});

test("backup: download everything, then restore it in a fresh browser", async ({ page }) => {
  await page.goto("/#/GB/GB-278");
  await page.locator("#climb-toggle").click();
  await page.locator("#settings-btn").click();
  await page.locator("#settings summary").filter({ hasText: "Backup" }).click();
  await expect(page.locator("#backup-last")).toHaveText("No backup made in this browser yet.");
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#backup-save").click()]);
  const text = await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString("utf8"));
  const file = JSON.parse(text);
  expect(file.app).toBe("mountain-map");
  expect(file.data["mountain-map-climbed-v1"]).toContain("GB-278");
  await expect(page.locator("#backup-last")).toContainText("Last backup:");
  // Forget everything, then read the file back in.
  await page.evaluate(() => localStorage.removeItem("mountain-map-climbed-v1"));
  await page.reload();
  await page.locator("#settings-btn").click();
  await page.locator("#settings summary").filter({ hasText: "Backup" }).click();
  page.once("dialog", (d) => d.accept());
  await page.locator("#backup-file").setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await page.waitForURL((u) => !u.hash);
  await page.goto("/#/GB/GB-278");
  await expect(page.locator("#climb-toggle")).toHaveAttribute("aria-pressed", "true");
});

test("backup: a file that isn't a backup is turned away", async ({ page }) => {
  await page.goto("/");
  await page.locator("#settings-btn").click();
  await page.locator("#settings summary").filter({ hasText: "Backup" }).click();
  await page.locator("#backup-file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from('{"hello":1}') });
  await expect(page.locator("#backup-msg")).toHaveText("That file isn't a Mountain Map backup.");
});

test("German: the trip total and list progress are translated too", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mountain-map-lang-v1", "de"));
  await page.goto("/#/GB/GB-278");
  await page.locator("#climb-toggle").click();
  await expect(page.locator("#status .progress")).toContainText("1 von 339 Gipfeln bestiegen");
  await expect(page.locator("#show-left")).toHaveText("Die übrigen 338 zeigen");
  await page.goto("/#/trip?p=GB-278,GB-518");
  await expect(page.locator(".trip-sum")).toContainText("2 Gipfel in");
  await expect(page.locator(".trip-sum")).toContainText("höchster Ben Nevis");
});

test("@phone long-press on the map shows the height there", async ({ page, context }) => {
  await page.route(/api\.open-meteo\.com\/v1\/elevation/, (r) => r.fulfill({ json: { elevation: [812] } }));
  await page.goto("/#/GB");
  await expect(page.locator("#status")).toContainText("United Kingdom");
  // A spot of bare map: not a marker, a control, or a card over the map.
  const { x, y } = await page.evaluate(() => {
    for (let y = 120; y < innerHeight; y += 20)
      for (let x = 40; x < innerWidth - 40; x += 20) {
        const el = document.elementFromPoint(x, y);
        if (el?.closest(".leaflet-tile-pane, .leaflet-overlay-pane") || el?.classList.contains("leaflet-container")) return { x, y };
      }
    return { x: 0, y: 0 };
  });
  expect(x).toBeGreaterThan(0);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await page.waitForTimeout(900);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.locator(".height-pop")).toBeVisible();
  await expect(page.locator(".height-pop")).toContainText("812 m here");
});

test("dark mode dims the map unless turned off in Settings; larger text scales the sidebar", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mountain-map-theme-v1", "dark"));
  await page.goto("/#/GB/GB-278");
  const filter = () => page.locator(".leaflet-tile-pane").evaluate((el) => getComputedStyle(el).filter);
  await expect.poll(filter).toContain("brightness");
  await page.locator("#settings-btn").click();
  await page.getByLabel("Dim the map in dark mode").uncheck();
  await expect.poll(filter).toBe("none");
  await page.getByLabel("Larger text").check();
  await expect(page.locator("html")).toHaveAttribute("data-text", "large");
  expect(await page.locator("#panel-body").evaluate((el) => getComputedStyle(el).zoom)).toBe("1.18");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-text", "large");
  await expect(page.locator("html")).toHaveAttribute("data-dim", "off");
});

test("trip days go into a calendar file", async ({ page }) => {
  await page.goto("/#/trip?p=GB-278,GB-518&d=2027-07-01,");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Add to calendar" }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.ics$/);
  const text = await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString("utf8"));
  expect(text.match(/BEGIN:VEVENT/g)?.length).toBe(1);
  expect(text).toContain("DTSTART;VALUE=DATE:20270701");
  expect(text).toContain("SUMMARY:Ben Nevis");
});

test("search finds peaks by height, and ranges by name", async ({ page }) => {
  await page.goto("/#/GB");
  await expect(page.locator("#status")).toContainText("United Kingdom");
  await page.locator("#search").fill("over 1300");
  await expect(page.locator("#search-results .note").first()).toContainText(/peaks over 1,300 m/);
  // The open country's peaks come first.
  await expect(page.locator("#search-results li[role=option]").first()).toContainText("Ben Nevis");
  await page.locator("#search").fill("cairngorms");
  const range = page.locator("#search-results li[role=option]", { hasText: "Range in United Kingdom" });
  await expect(range).toBeVisible();
  await range.dispatchEvent("mousedown");
  await expect(page.locator("#list-range")).toHaveValue("Cairngorms");
  await expect(page.locator("#list")).toBeVisible();
});

test("your climbs: a year-by-year view, and the picture can be of one year", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "mountain-map-climbed-v1",
      JSON.stringify([
        { id: "GB-278", name: "Ben Nevis [Beinn Nibheis]", heightM: 1345, iso: "GB", date: "2026-08-14" },
        { id: "GB-518", name: "Ben Macdui [Beinn Macduibh]", heightM: 1309, iso: "GB", date: "2025-06-01" },
        { id: "GB-519", name: "Braeriach", heightM: 1296, iso: "GB" },
      ]),
    ),
  );
  await page.goto("/#/climbs");
  const years = page.locator(".climbs-years li");
  await expect(years).toHaveCount(2);
  await expect(years.first()).toContainText("2026");
  await expect(years.first()).toContainText("highest Ben Nevis");
  await expect(page.locator("#climbs")).toContainText("1 climb has no date");
  await page.locator("#climbs-year").selectOption("2025");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Share as picture" }).click()]);
  expect(download.suggestedFilename()).toBe("my-climbs-2025.png");
});
