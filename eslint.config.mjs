import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier";
import boundaries from "eslint-plugin-boundaries";
import checkFile from "eslint-plugin-check-file";
import jsxA11y from "eslint-plugin-jsx-a11y";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import unusedImports from "eslint-plugin-unused-imports";
import tseslint from "typescript-eslint";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,

  // Full jsx-a11y recommended (next/core-web-vitals only enables a subset).
  // Use the plugin registration provided by eslint-config-next — only inject extra rules.
  {
    files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
    rules: jsxA11y.flatConfigs.recommended.rules,
  },

  {
    settings: {
      "import/resolver": {
        typescript: { project: "./tsconfig.json" },
        node: true,
      },
      "boundaries/elements": [
        { type: "app", pattern: "src/app/**" },
        { type: "feature", pattern: "src/features/*", mode: "folder", capture: ["feature"] },
        { type: "shared", pattern: "src/shared/**" },
        { type: "testing", pattern: "src/testing/**" },
      ],
      "boundaries/ignore": ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}", "**/*.stories.{ts,tsx}"],
    },
    plugins: {
      "simple-import-sort": simpleImportSort,
      "unused-imports": unusedImports,
      boundaries,
      "check-file": checkFile,
    },
    rules: {
      // Import sorting
      "simple-import-sort/imports": [
        "error",
        {
          groups: [
            ["^\\u0000"],
            ["^node:"],
            ["^react$", "^next(/.*)?$", "^@?\\w"],
            ["^@/"],
            ["^\\.\\.(?!/?$)", "^\\.\\./?$"],
            ["^\\./(?=.*/)(?!/?$)", "^\\.(?!/?$)", "^\\./?$"],
            ["^.+\\.s?css$"],
          ],
        },
      ],
      "simple-import-sort/exports": "error",

      // Unused
      "unused-imports/no-unused-imports": "error",
      "unused-imports/no-unused-vars": [
        "warn",
        {
          vars: "all",
          varsIgnorePattern: "^_",
          args: "after-used",
          argsIgnorePattern: "^_",
        },
      ],

      // Use `@/shared/lib/logger` instead of bare console.*. The logger file itself is exempted below.
      "no-console": "error",
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "axios",
              message: "Use fetch wrapper in @/shared/lib/apiClient instead.",
            },
            // TanStack Query cache must NEVER be persisted to localStorage / sessionStorage.
            // PII / auth tokens would land on disk and be exfiltratable via XSS.
            // See AGENTS.md §7 "localStorage / sessionStorage への永続化は禁止".
            {
              name: "@tanstack/react-query-persist-client",
              message:
                "Persisting the query cache is forbidden — PII / tokens would land on disk. See AGENTS.md §7.",
            },
            {
              name: "@tanstack/query-async-storage-persister",
              message:
                "Persisting the query cache is forbidden — PII / tokens would land on disk. See AGENTS.md §7.",
            },
            {
              name: "@tanstack/query-sync-storage-persister",
              message:
                "Persisting the query cache is forbidden — PII / tokens would land on disk. See AGENTS.md §7.",
            },
          ],
          patterns: [
            {
              // Force features to be imported via their barrel only.
              // Allowed:  @/features/<name>
              // Denied:   @/features/<name>/components/Foo, @/features/<name>/api, ...
              group: ["@/features/*/*"],
              message:
                "Import features through their barrel: `@/features/<name>` (re-export from features/<name>/index.ts).",
            },
          ],
        },
      ],

      // Boundaries (bulletproof-react layering) — v6 syntax
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          rules: [
            {
              from: { type: "app" },
              allow: { to: { type: ["feature", "shared", "testing"] } },
            },
            {
              from: { type: "feature" },
              allow: [
                { to: { type: "feature", captured: { feature: "{{from.feature}}" } } },
                { to: { type: ["shared", "testing"] } },
              ],
            },
            {
              from: { type: "shared" },
              allow: { to: { type: "shared" } },
            },
            {
              from: { type: "testing" },
              allow: { to: { type: ["shared", "testing"] } },
            },
          ],
        },
      ],

      // Filename conventions — PascalCase for components/errors/providers, camelCase for everything else
      "check-file/filename-naming-convention": [
        "error",
        {
          "src/shared/components/**/*.{ts,tsx}": "PASCAL_CASE",
          "src/shared/errors/**/*.{ts,tsx}": "PASCAL_CASE",
          "src/shared/providers/**/*.{ts,tsx}": "PASCAL_CASE",
          "src/features/**/components/**/*.{ts,tsx}": "PASCAL_CASE",
          "src/shared/hooks/**/*.{ts,tsx}": "CAMEL_CASE",
          "src/shared/lib/**/*.{ts,tsx}": "CAMEL_CASE",
          "src/shared/utils/**/*.{ts,tsx}": "CAMEL_CASE",
          "src/shared/stores/**/*.{ts,tsx}": "CAMEL_CASE",
          "src/shared/types/**/*.{ts,tsx}": "CAMEL_CASE",
          "src/shared/config/**/*.{ts,tsx}": "CAMEL_CASE",
        },
        { ignoreMiddleExtensions: true },
      ],
      "check-file/folder-naming-convention": [
        "error",
        {
          "src/features/*": "KEBAB_CASE",
          "src/shared/*/!(__tests__)": "KEBAB_CASE",
        },
      ],

      // Readability (warn-level — promote later)
      "no-nested-ternary": "warn",
      "arrow-body-style": ["warn", "as-needed"],
      "max-params": ["warn", 4],
    },
  },

  // Type-aware lint — catches AI mistakes: forgotten await, async in void context
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: {
      parserOptions: {
        project: "./tsconfig.json",
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { "@typescript-eslint": tseslint.plugin },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      // { checksVoidReturn: { attributes: false } } — allows async event handlers in JSX
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: { attributes: false } },
      ],
      "@typescript-eslint/await-thenable": "error",
    },
  },

  // App Router: special filename rules don't apply
  {
    files: ["src/app/**/*.{ts,tsx}"],
    rules: {
      "check-file/filename-naming-convention": "off",
      "check-file/folder-naming-convention": "off",
    },
  },

  // Force features/shared layers to use the shared apiClient instead of bare fetch().
  // RSC under src/app/** is intentionally exempted because Next 16 docs recommend
  // raw fetch() with explicit cache / revalidate options for data loading.
  // The apiClient itself is also exempted — it's the one place fetch() lives.
  {
    files: ["src/features/**/*.{ts,tsx}", "src/shared/**/*.{ts,tsx}"],
    ignores: ["src/shared/lib/apiClient.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          name: "fetch",
          message: "Use `apiFetch` from @/shared/lib/apiClient instead of bare fetch().",
        },
      ],
    },
  },

  // Root config files
  {
    files: ["*.config.{ts,mjs,cjs,js}", "plopfile.{mjs,cjs,js}"],
    rules: {
      "check-file/filename-naming-convention": "off",
    },
  },

  // Storybook config + stories — relax filename / a11y rules
  {
    files: [".storybook/**/*.{ts,tsx}", "**/*.stories.{ts,tsx}"],
    rules: {
      "check-file/filename-naming-convention": "off",
    },
  },

  // logger is the only place allowed to call console.* directly
  {
    files: ["src/shared/lib/logger.ts"],
    rules: { "no-console": "off" },
  },

  prettier,

  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "node_modules/**",
    "next-env.d.ts",
    "public/mockServiceWorker.js",
    "plop-templates/**",
    "storybook-static/**",
    "scripts/**",
    // Playwright Test Agents の seed テンプレ。`expect` / `page` を未使用のまま残しておかないと
    // generator agent が「ここから書き起こす」雛形として使えない。lint は適用しない。
    "tests/seed.spec.ts",
  ]),
]);

export default eslintConfig;
