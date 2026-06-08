#!/usr/bin/env node
/**
 * Static check: every Server Action and every mutation Route Handler must
 * call requireAuth() or requireRole() somewhere in the file.
 *
 * Why a separate script (not pure ESLint):
 *   ESLint rules that span "first line of every exported async function" are
 *   awkward and slow; a file-level grep is good enough and stays auditable.
 *   This check runs in `pnpm run verify` / `verify:fast`, so AI-generated
 *   mutations without authz get caught before they merge.
 *
 * Detection:
 *   - File-level "use server" directive  → Server Actions module
 *   - src/app/api/.../route.ts that exports POST/PUT/PATCH/DELETE
 *
 * Required: file contains `requireAuth(` or `requireRole(`.
 * Escape:   add `// auth:public — <reason>` to the file (intentional public endpoint).
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../src", import.meta.url));

const ROUTE_FILE = /\/app\/api\/.+\/route\.tsx?$/;
const MUTATION_EXPORT = /\bexport\s+(?:async\s+)?function\s+(POST|PUT|PATCH|DELETE)\b/;
const MUTATION_CONST = /\bexport\s+(?:const|let|var)\s+(POST|PUT|PATCH|DELETE)\b/;
const USE_SERVER = /^\s*["']use server["']\s*;?/m;
const AUTH_CALL = /\brequire(?:Auth|Role)\s*\(/;
const PUBLIC_ESCAPE = /\/\/\s*auth:public/;

async function walk(dir) {
  const out = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    if (e.name === "node_modules" || e.name === ".next" || e.name.startsWith(".")) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...(await walk(p)));
    } else if (/\.tsx?$/.test(e.name) && !/\.(test|spec|stories)\.tsx?$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

function leadingUseServer(source) {
  // "use server" must precede the first non-comment statement to apply file-wide.
  // Skip the BOM + leading comments + whitespace, then test.
  const stripped = source.replace(/^﻿/, "").replace(/^(?:\s|\/\/.*\n|\/\*[\s\S]*?\*\/)*/, "");
  return USE_SERVER.test(stripped.slice(0, 60));
}

const violations = [];
const files = await walk(SRC);

for (const file of files) {
  const source = await readFile(file, "utf8");
  if (PUBLIC_ESCAPE.test(source)) continue;

  const isRoute = ROUTE_FILE.test(file);
  const hasMutationHandler =
    isRoute && (MUTATION_EXPORT.test(source) || MUTATION_CONST.test(source));
  const isServerAction = leadingUseServer(source);

  if (!hasMutationHandler && !isServerAction) continue;
  if (AUTH_CALL.test(source)) continue;

  violations.push({
    file,
    kind: isServerAction ? "server-action" : "route-handler-mutation",
  });
}

if (violations.length > 0) {
  console.error("\n[check:auth] Missing requireAuth()/requireRole() in mutation files:\n");
  for (const v of violations) {
    console.error(`  [${v.kind}] ${v.file}`);
  }
  console.error(
    "\nFix: add `await requireAuth()` at the top of every mutation, or mark the file public with `// auth:public — <reason>`.\n",
  );
  process.exit(1);
}

console.log(
  "[check:auth] OK — all server actions and mutation route handlers gate on requireAuth/requireRole",
);
