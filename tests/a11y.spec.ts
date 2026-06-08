import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Page-level a11y. Storybook test-runner covers component-level violations,
// but only Playwright sees the fully-hydrated app with real routing, real CSP,
// real focus order — i.e. the things that only break on the actual page.
//
// Tagged @smoke so it runs in `pnpm run smoke` and gates CI alongside the
// other critical checks. If a new violation lands, fix the markup — do NOT
// suppress with `.disableRules()` without a comment explaining why.

const SCAN_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

test("home page has no detectable a11y violations @smoke", async ({ page }) => {
  await page.goto("/");

  const results = await new AxeBuilder({ page }).withTags(SCAN_TAGS).analyze();

  expect(
    results.violations,
    `axe found ${results.violations.length} violation(s):\n${results.violations
      .map((v) => `  - [${v.id}] ${v.help} (${v.nodes.length} node(s)) — ${v.helpUrl}`)
      .join("\n")}`,
  ).toEqual([]);
});
