/**
 * Plop generators for scaffolding bulletproof-react units.
 * Usage: pnpm generate
 */
export default function plopfile(plop) {
  plop.setGenerator("feature", {
    description: "Create a new feature module under src/features",
    prompts: [
      {
        type: "input",
        name: "name",
        message: "Feature name (kebab-case):",
        validate: (v) => /^[a-z][a-z0-9-]*$/.test(v) || "Use kebab-case",
      },
    ],
    actions: [
      {
        type: "add",
        path: "src/features/{{name}}/api/index.ts",
        templateFile: "plop-templates/feature/api.ts.hbs",
      },
      {
        type: "add",
        path: "src/features/{{name}}/actions/index.ts",
        templateFile: "plop-templates/feature/actions.ts.hbs",
      },
      {
        type: "add",
        path: "src/features/{{name}}/components/index.ts",
        templateFile: "plop-templates/feature/components.ts.hbs",
      },
      {
        type: "add",
        path: "src/features/{{name}}/hooks/index.ts",
        templateFile: "plop-templates/feature/hooks.ts.hbs",
      },
      {
        type: "add",
        path: "src/features/{{name}}/stores/index.ts",
        templateFile: "plop-templates/feature/stores.ts.hbs",
      },
      {
        type: "add",
        path: "src/features/{{name}}/types/index.ts",
        templateFile: "plop-templates/feature/types.ts.hbs",
      },
      {
        type: "add",
        path: "src/features/{{name}}/utils/index.ts",
        templateFile: "plop-templates/feature/utils.ts.hbs",
      },
      {
        type: "add",
        path: "src/features/{{name}}/index.ts",
        templateFile: "plop-templates/feature/index.ts.hbs",
      },
    ],
  });

  plop.setGenerator("route-segment", {
    description: "Create error.tsx / not-found.tsx / loading.tsx under src/app/<segment>",
    prompts: [
      {
        type: "input",
        name: "segment",
        message: "Route segment path under src/app (e.g. 'dashboard' or 'dashboard/[id]'):",
        validate: (v) => /^[a-z0-9\-_/\[\]]+$/i.test(v) || "Invalid segment path",
      },
      {
        type: "input",
        name: "name",
        message: "Component basename (PascalCase, used in displayName):",
        validate: (v) => /^[A-Z][A-Za-z0-9]*$/.test(v) || "Use PascalCase",
      },
    ],
    actions: [
      {
        type: "add",
        path: "src/app/{{segment}}/error.tsx",
        templateFile: "plop-templates/route-segment/error.tsx.hbs",
      },
      {
        type: "add",
        path: "src/app/{{segment}}/not-found.tsx",
        templateFile: "plop-templates/route-segment/not-found.tsx.hbs",
      },
      {
        type: "add",
        path: "src/app/{{segment}}/loading.tsx",
        templateFile: "plop-templates/route-segment/loading.tsx.hbs",
      },
      {
        // Smoke spec lives in /tests and is auto-tagged @smoke so `pnpm run smoke`
        // picks it up. Filename uses the PascalCase component name (kebabed) to
        // avoid `/` and `[` in path. Edit the URL inside if the segment has
        // dynamic params.
        type: "add",
        path: "tests/{{kebabCase name}}.spec.ts",
        templateFile: "plop-templates/route-segment/spec.ts.hbs",
      },
    ],
  });

  plop.setGenerator("component", {
    description: "Create a shared UI component under src/shared/components/ui",
    prompts: [
      {
        type: "input",
        name: "name",
        message: "Component name (PascalCase):",
        validate: (v) => /^[A-Z][A-Za-z0-9]*$/.test(v) || "Use PascalCase",
      },
    ],
    actions: [
      {
        type: "add",
        path: "src/shared/components/ui/{{kebabCase name}}/{{pascalCase name}}.tsx",
        templateFile: "plop-templates/component/component.tsx.hbs",
      },
      {
        type: "add",
        path: "src/shared/components/ui/{{kebabCase name}}/{{pascalCase name}}.test.tsx",
        templateFile: "plop-templates/component/component.test.tsx.hbs",
      },
      {
        type: "add",
        path: "src/shared/components/ui/{{kebabCase name}}/index.ts",
        templateFile: "plop-templates/component/index.ts.hbs",
      },
    ],
  });
}
