import { getStoryContext, type TestRunnerConfig } from "@storybook/test-runner";
import { checkA11y, injectAxe } from "axe-playwright";

// Storybook test-runner config.
//   - Runs every story headlessly in Chromium.
//   - Asserts `play` functions, rendering errors, and (here) axe-core a11y rules.
//   - Stories can opt out per-story with `parameters: { a11y: { disable: true } }`.
//   - Rule overrides live per-story in `parameters.a11y.config`.
const config: TestRunnerConfig = {
  async preVisit(page) {
    await injectAxe(page);
  },
  async postVisit(page, context) {
    const storyContext = await getStoryContext(page, context);
    const a11yParams = storyContext.parameters?.a11y;
    if (a11yParams?.disable) return;
    await checkA11y(page, "#storybook-root", {
      detailedReport: true,
      detailedReportOptions: { html: true },
      axeOptions: a11yParams?.config,
    });
  },
};

export default config;
