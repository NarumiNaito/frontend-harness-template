#!/usr/bin/env node
/**
 * License gate. Fails CI / `verify` if a production dependency ships under a
 * license that is incompatible with closed-source / commercial distribution.
 *
 * Why this exists (and why it isn't replaced by `pnpm licenses list`):
 *   - `pnpm licenses` only *reports*; it never fails the build.
 *   - Dependabot opens PRs but doesn't read license strings, so a copyleft
 *     dependency can slide in through a transitive bump without anyone noticing.
 *   - This script reads the same `pnpm licenses list --prod --json` output and
 *     exits non-zero when a BLOCKED license appears, gating the merge.
 *
 * Tuning:
 *   - BLOCKED: SPDX identifiers we never want in production code shipped to
 *     end users. Copyleft (GPL/AGPL/SSPL) and non-commercial CC variants only.
 *     This is intentionally conservative — devDependencies are not checked
 *     because they don't ship.
 *   - ALLOWED_OVERRIDES: rare cases where a transitive dep is dual-licensed
 *     or the BLOCKED match is a false positive (e.g. a polyfill that's MIT
 *     in practice but mis-declared). Add `name@version` and document why.
 *
 * SPDX expressions like "(MIT OR Apache-2.0)" are split on OR/AND. As long
 * as ONE clause is not blocked, the package passes. This matches how legal
 * teams typically read SPDX expressions.
 */
import { execSync } from "node:child_process";

const BLOCKED = new Set([
  // Strong copyleft — forces source disclosure of linked code.
  "GPL-1.0",
  "GPL-1.0-only",
  "GPL-1.0-or-later",
  "GPL-2.0",
  "GPL-2.0-only",
  "GPL-2.0-or-later",
  "GPL-3.0",
  "GPL-3.0-only",
  "GPL-3.0-or-later",
  "AGPL-1.0",
  "AGPL-1.0-only",
  "AGPL-1.0-or-later",
  "AGPL-3.0",
  "AGPL-3.0-only",
  "AGPL-3.0-or-later",
  // Network copyleft — incompatible with SaaS distribution.
  "SSPL-1.0",
  // Non-commercial Creative Commons — incompatible with paid products.
  "CC-BY-NC-1.0",
  "CC-BY-NC-2.0",
  "CC-BY-NC-2.5",
  "CC-BY-NC-3.0",
  "CC-BY-NC-4.0",
  "CC-BY-NC-SA-1.0",
  "CC-BY-NC-SA-2.0",
  "CC-BY-NC-SA-2.5",
  "CC-BY-NC-SA-3.0",
  "CC-BY-NC-SA-4.0",
  "CC-BY-NC-ND-1.0",
  "CC-BY-NC-ND-2.0",
  "CC-BY-NC-ND-2.5",
  "CC-BY-NC-ND-3.0",
  "CC-BY-NC-ND-4.0",
  // No license declared = no permission granted. Treat as blocked.
  "UNLICENSED",
  "UNKNOWN",
]);

/**
 * `<name>@<version>` overrides. Use sparingly — add a comment with the
 * legal review reasoning when overriding.
 * @type {Set<string>}
 */
const ALLOWED_OVERRIDES = new Set([
  // Example:
  // "some-pkg@1.2.3", // Dual-licensed MIT/GPL upstream, vendored MIT bundle only.
]);

/** Split an SPDX expression like "(MIT OR Apache-2.0)" into its atomic tokens. */
function splitSpdx(expr) {
  return expr
    .replace(/[()]/g, " ")
    .split(/\s+(?:OR|AND|WITH)\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** True iff every clause in the SPDX expression is in BLOCKED. */
function isBlocked(licenseExpr) {
  if (!licenseExpr) return true; // missing license string = blocked
  const tokens = splitSpdx(licenseExpr);
  if (tokens.length === 0) return true;
  return tokens.every((t) => BLOCKED.has(t));
}

let raw;
try {
  raw = execSync("pnpm licenses list --prod --json", {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    maxBuffer: 50 * 1024 * 1024,
  });
} catch (err) {
  console.error("Failed to run `pnpm licenses list --prod --json`:", err.message);
  process.exit(2);
}

let data;
try {
  data = JSON.parse(raw);
} catch (err) {
  console.error("Failed to parse pnpm licenses output as JSON:", err.message);
  process.exit(2);
}

const violations = [];
let total = 0;

for (const [licenseKey, packages] of Object.entries(data)) {
  for (const pkg of packages) {
    const license = pkg.license || licenseKey;
    for (const version of pkg.versions ?? [pkg.version]) {
      total++;
      const id = `${pkg.name}@${version}`;
      if (ALLOWED_OVERRIDES.has(id)) continue;
      if (isBlocked(license)) {
        violations.push({ id, license });
      }
    }
  }
}

if (violations.length > 0) {
  console.error("\nLicense check FAILED — disallowed licenses in production dependencies:\n");
  for (const v of violations.sort((a, b) => a.id.localeCompare(b.id))) {
    console.error(`  ${v.id.padEnd(60)} ${v.license}`);
  }
  console.error("\nResolve by one of:");
  console.error("  1. Replacing the dependency with a permissively-licensed alternative.");
  console.error("  2. Removing the dependency entirely.");
  console.error("  3. If after legal review the license IS acceptable, add the");
  console.error("     `name@version` to ALLOWED_OVERRIDES in scripts/check-licenses.mjs");
  console.error("     with a comment explaining the legal reasoning.\n");
  process.exit(1);
}

console.log(`License check passed (${total} production packages, 0 blocked).`);
