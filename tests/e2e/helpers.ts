import type { Page } from "@playwright/test";

/** Map tiles and the forecast come from other sites: answer them locally so tests are fast and steady. */
export async function stubOutside(page: Page) {
  await page.route(/tile\.opentopomap\.org|tiles\.maps\.eox\.at/, (r) =>
    r.fulfill({
      status: 200,
      contentType: "image/png",
      headers: { "access-control-allow-origin": "*" },
      // 1x1 transparent PNG
      body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64"),
    }),
  );
  await page.route(/api\.open-meteo\.com/, (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        daily: {
          time: ["2027-07-01", "2027-07-02", "2027-07-03"],
          weather_code: [0, 3, 95],
          temperature_2m_max: [5, 3, 1],
          temperature_2m_min: [-2, -4, -6],
          precipitation_probability_max: [0, 20, 80],
          wind_speed_10m_max: [15, 30, 50],
          wind_gusts_10m_max: [25, 45, 90],
        },
        hourly: { time: ["2027-07-01T12:00"], freezing_level_height: [3900] },
      }),
    }),
  );
}

/** Fresh start: no saved filters, list or climbed peaks. */
export async function fresh(page: Page) {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("e2e-cleared")) {
      localStorage.clear();
      sessionStorage.setItem("e2e-cleared", "1");
    }
  });
}
