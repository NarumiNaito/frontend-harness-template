import { expect, test } from "@playwright/test";

// VRT template — kept as a `fixme` until the home page has real content worth
// snapshotting. When the page is fleshed out:
//   1. Remove `test.fixme(...)` and use `test(...)`.
//   2. Run `pnpm exec playwright test tests/visual --update-snapshots` in the
//      target environment (CI / Linux container) to generate the baseline.
//   3. Commit the generated `home.spec.ts-snapshots/*.png`.
//
// Why @smoke: VRT failure on the home page is a "ship-blocker" class of regression.
// Why @visual: lets `pnpm run smoke:visual` (future) filter just visual checks.
test.fixme("home page visual baseline @smoke @visual", async ({ page }) => {
  await page.goto("/");
  // Wait for fonts + late-mounting client islands so the screenshot is stable.
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveScreenshot("home.png", {
    fullPage: true,
    // mask: [page.locator("[data-vrt-mask]")], // <- add per-render dynamic regions here
  });
});
