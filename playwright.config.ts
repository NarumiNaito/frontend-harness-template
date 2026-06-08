import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3000);
const baseURL = process.env.PLAYWRIGHT_TEST_BASE_URL ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  // VRT (toHaveScreenshot) defaults.
  //   - threshold / maxDiffPixelRatio: tolerate sub-pixel antialiasing diff but
  //     fail on real layout regressions. Tune per-test if too noisy.
  //   - animations: "disabled" forces CSS animations / transitions to their end
  //     state so screenshots are deterministic.
  //   - baselines live next to each spec as `<spec>-snapshots/<name>-<project>-<platform>.png`.
  //     macOS dev and Linux CI render slightly differently — commit linux baselines
  //     (generate via CI with --update-snapshots) and let dev runs ignore platform
  //     mismatch by name (Playwright auto-suffixes by platform).
  expect: {
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.02,
      threshold: 0.2,
      animations: "disabled",
    },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Local: use dev server for fast iteration.
    // CI: run against the production server so security headers, caching, and
    //     bundle behavior reflect what actually ships. Requires `pnpm run build`
    //     to have run first (see .github/workflows/ci.yml).
    command: process.env.CI ? "pnpm run start" : "pnpm run dev",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
