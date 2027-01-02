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

test("the new controls have names: Settings, trip days and compare, climb notes, section links", async ({ page }) => {
  const unnamed = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, summary, [role=button], [role=option]")]
        .filter((el) => el.getClientRects().length && !el.closest("[inert], [aria-hidden=true]"))
        .filter((el) => {
          const label = el.getAttribute("aria-label") || (el as HTMLInputElement).labels?.[0]?.textContent || el.textContent || el.title;
          return !label?.trim();
        })
        .map((el) => el.outerHTML.slice(0, 80)),
    );
  await page.goto("/#/GB/GB-278");
  await page.locator("#climb-toggle").click();
  await page.getByText("Your notes").click();
  await page.locator("#settings-btn").click();
  await page.locator("#settings summary").first().click();
  expect(await unnamed()).toEqual([]);
  await expect(page.getByRole("navigation", { name: "Sections" })).toBeVisible();
  await expect(page.locator(".fold-btn").filter({ hasText: /^Gear$/ })).toHaveAttribute("aria-expanded", /true|false/);
  await page.keyboard.press("Escape");
  await page.goto("/#/trip?p=GB-278,GB-518");
  // The card draws twice (names first, then the full peaks), so open the comparison once it has settled.
  await expect(async () => {
    if (!(await page.locator(".trip-compare").evaluate((d: HTMLDetailsElement) => d.open))) await page.getByText("Compare side by side").click();
    await expect(page.getByRole("region", { name: "Comparison table" })).toBeVisible({ timeout: 500 });
  }).toPass();
  expect(await unnamed()).toEqual([]);
  await expect(page.getByRole("columnheader", { name: /Ben Nevis/ })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "Height" })).toBeVisible();
});
