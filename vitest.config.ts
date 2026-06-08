import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/testing/setup.ts"],
    css: false,
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules", "tests", ".next"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      exclude: [
        "node_modules/**",
        ".next/**",
        "coverage/**",
        "**/*.config.*",
        "**/*.d.ts",
        "src/testing/**",
        "tests/**",
        "plop-templates/**",
        // Generated index files / barrels — no logic to cover.
        "**/index.ts",
        // Storybook story files — visual tests live in Storybook itself.
        "**/*.stories.{ts,tsx}",
      ],
      // Coverage gate (global only — `perFile` intentionally NOT enabled).
      //
      // Template-stage rationale:
      //   - Global 60% catches "tests density dropped overall" but lets a
      //     newly-added file ship with smoke coverage while its tests are
      //     fleshed out in follow-up PRs.
      //   - `perFile` would break CI any time a new file lands with low
      //     coverage — too aggressive for a template that ships with most
      //     files untested. Turn it on (set `perFile: true`, threshold ~50)
      //     once the codebase has real tests across most modules.
      //   - 100% is intentionally never the gate: it creates perverse
      //     incentives (deleting hard-to-test branches just to clear it).
      //
      // Tightening direction (60 → 70 → 80) is encouraged. Loosening is a
      // CI red flag — require a PR-body reason.
      thresholds: {
        lines: 60,
        functions: 60,
        branches: 60,
        statements: 60,
        autoUpdate: false,
      },
    },
  },
});
