// What a screen reader would announce, from the browser's accessibility tree (the tree VoiceOver and
// NVDA read). Not a substitute for listening with one, but it catches missing or garbled names.
import { test, expect } from "@playwright/test";
import { stubOutside, fresh } from "./helpers";

/** Chrome puts a space before a comma that starts a new block ("Albania , 100 peaks"); readers just pause. */
const spoken = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/, /g, " ?, ")}`);

test.beforeEach(async ({ page }) => {
  await fresh(page);
  await stubOutside(page);
});

test("world view: landmarks, headings and country buttons read cleanly", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName("Mountain Map");
  await expect(page.getByRole("combobox", { name: "Search mountains and countries" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: /Countries with mountain data/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Europe \d+ countries$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: spoken("Austria, 2,278 peaks, 2,000 m+") })).toBeVisible();
});

test("country view: back button, list rows and filter options have clear names", async ({ page }) => {
  await page.goto("/#/CH");
  await expect(page.getByRole("button", { name: "Back to world" })).toBeVisible();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByRole("list", { name: "Peaks" })).toBeVisible();
  await expect(page.getByRole("button", { name: spoken("Dufourspitze, Pennine Alps, 4,634 m, Technical") })).toBeVisible();
  await page.getByRole("button", { name: /^Filters/ }).click();
  await expect(page.getByRole("checkbox", { name: /^Easy ?, \d+ peaks$/ })).toBeVisible();
});

test("search results and the peak panel are named", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "Search mountains and countries" }).fill("matterhorn");
  await expect(page.getByRole("option", { name: spoken("Matterhorn, Pennine Alps, Switzerland, 4,478 m, Technical") })).toBeVisible();
  await page.goto("/#/CH/CH-osm365064161");
  await expect(page.getByRole("complementary", { name: "Breithorn Westgipfel" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Forecast at the summit height" })).toBeVisible();
  await expect(page.locator(".nearby button").first()).toHaveAccessibleName(/ ?, .+ ?, .+ away$/);
});

test("every visible control has a name", async ({ page }) => {
  for (const url of ["/", "/#/CH", "/#/CH/CH-osm365064161"]) {
    await page.goto(url);
    await page.waitForTimeout(800);
    const unnamed = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [role=button], [role=option]")]
        .filter((el) => el.getClientRects().length && !el.closest("[inert], [aria-hidden=true]"))
        .filter((el) => {
          const label = el.getAttribute("aria-label") || (el as HTMLInputElement).labels?.[0]?.textContent || el.textContent || el.title;
          return !label?.trim();
        })
        .map((el) => el.outerHTML.slice(0, 80)),
    );
    expect(unnamed, url).toEqual([]);
  }
});
