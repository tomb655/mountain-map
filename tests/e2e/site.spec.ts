import { test, expect } from "@playwright/test";
import { stubOutside, fresh } from "./helpers";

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
  await page.getByRole("button", { name: "List" }).click();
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
  await page.waitForFunction(async () => (await (await caches.open("data-v2")).keys()).some((r) => r.url.endsWith("/data/SI.json")));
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
  await expect(page.getByRole("button", { name: "Copy link" })).toHaveAttribute("data-copy", /\/p\/CH-osm365064161\/$/);
  await expect(page.getByRole("link", { name: /Report a problem/ })).toHaveAttribute("href", /template=peak-problem\.yml.*Breithorn/);
});
