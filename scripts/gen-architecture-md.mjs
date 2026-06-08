#!/usr/bin/env node
/**
 * Regenerate docs/architecture.md from the live src/ dependency graph.
 *
 * Output: a Mermaid flowchart wrapped in a Markdown code fence, so GitHub
 * renders it inline (no graphviz install required by reviewers). Run this
 * after any significant restructure of src/ and commit the diff — the file
 * is intentionally committed so AI agents can see the architecture without
 * running tools.
 *
 * For a full-fidelity SVG (with depcruise rule violations highlighted),
 * install graphviz locally and run `pnpm run arch:graph` instead. That
 * output (arch.svg) is gitignored.
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..");
const OUT_PATH = resolve(REPO_ROOT, "docs/architecture.md");

const MERMAID_START = "```mermaid";
const MERMAID_END = "```";

const mermaid = execSync(
  "pnpm exec depcruise src --config --output-type mermaid --include-only '^src'",
  { encoding: "utf8", cwd: REPO_ROOT, maxBuffer: 50 * 1024 * 1024 },
).trim();

const existing = readFileSync(OUT_PATH, "utf8");

// Replace only the fenced mermaid block. The surrounding prose (headings,
// regeneration instructions, dependency rules summary) is hand-curated and
// must survive regeneration.
const startIdx = existing.indexOf(MERMAID_START);
const endIdx =
  startIdx === -1 ? -1 : existing.indexOf(MERMAID_END, startIdx + MERMAID_START.length);

if (startIdx === -1 || endIdx === -1) {
  console.error(
    `Could not find a Mermaid code fence in ${OUT_PATH}. Re-create the file from the template or add a \`\`\`mermaid block to it.`,
  );
  process.exit(1);
}

const next =
  existing.slice(0, startIdx + MERMAID_START.length) +
  "\n" +
  mermaid +
  "\n" +
  existing.slice(endIdx);

if (next === existing) {
  console.log("docs/architecture.md unchanged.");
} else {
  writeFileSync(OUT_PATH, next, "utf8");
  console.log("docs/architecture.md updated.");
}
