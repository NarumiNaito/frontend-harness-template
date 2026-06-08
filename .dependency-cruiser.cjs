/**
 * dependency-cruiser config — architectural belt-and-suspenders.
 * Enforces bulletproof-react layering: app → features → shared.
 * Run: pnpm run arch
 * Graph: pnpm run arch:graph (requires graphviz)
 */
module.exports = {
  forbidden: [
    {
      name: "no-cross-feature-imports",
      severity: "error",
      comment:
        "features must not import from one another. Move shared code to lib/utils/components.",
      from: { path: "^src/features/([^/]+)/" },
      to: {
        path: "^src/features/(?!$1/)([^/]+)/",
        pathNot: "\\.test\\.[tj]sx?$",
      },
    },
    {
      name: "no-shared-importing-feature",
      severity: "error",
      comment: "Shared layer cannot import from features.",
      from: { path: "^src/shared/" },
      to: { path: "^src/features/" },
    },
    {
      name: "no-shared-importing-app",
      severity: "error",
      comment: "Shared layers and features cannot depend on the app router segment.",
      from: { path: "^src/(shared|features)/" },
      to: { path: "^src/app/" },
    },
    {
      name: "no-circular",
      severity: "error",
      comment: "Circular dependencies are forbidden.",
      from: {},
      to: { circular: true },
    },
    {
      name: "no-orphans",
      severity: "warn",
      comment: "Orphan modules indicate dead code.",
      from: {
        orphan: true,
        pathNot: [
          "(^|/)\\.[^/]+\\.(js|cjs|mjs|ts|json)$",
          "\\.d\\.ts$",
          "(^|/)tsconfig\\.json$",
          "(^|/)(babel|webpack|next|playwright|vitest|plopfile|commitlint)\\.config\\.[^/]+$",
          "^src/app/",
          "^src/proxy\\.ts$",
          "^src/shared/types/",
          "^src/shared/observability/sentryRedact\\.ts$",
          "^src/testing/",
          "^plop-templates/",
          "^tests/",
          "^\\.storybook/",
          "\\.stories\\.[tj]sx?$",
        ],
      },
      to: {},
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
      mainFields: ["main", "module"],
    },
    reporterOptions: {
      dot: {
        collapsePattern: "node_modules/(@[^/]+/[^/]+|[^/]+)",
      },
    },
  },
};
