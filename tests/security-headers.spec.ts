import { expect, test } from "@playwright/test";

// Locks in the security headers configured in next.config.ts so a future edit
// (or AI suggestion) that weakens CSP / HSTS / framing protections fails CI
// instead of shipping silently. Tagged @smoke so it runs on every UI PR.
test("security headers are present and not weakened @smoke", async ({ page }) => {
  const response = await page.goto("/");
  expect(response, "GET / should return a response").not.toBeNull();
  const headers = response!.headers();

  // Framing / sniffing / referrer leaks.
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");

  // HSTS — must include a long max-age, subdomains, and preload flag.
  const hsts = headers["strict-transport-security"] ?? "";
  expect(hsts).toMatch(/max-age=\d{7,}/);
  expect(hsts).toContain("includeSubDomains");
  expect(hsts).toContain("preload");

  // Permissions-Policy — these powerful APIs must stay disabled by default.
  const permissions = headers["permissions-policy"] ?? "";
  for (const directive of ["camera=()", "microphone=()", "geolocation=()"]) {
    expect(permissions).toContain(directive);
  }

  // CSP — issued per-request by src/proxy.ts (nonce-based).
  const csp = headers["content-security-policy"] ?? "";
  expect(csp, "CSP header is missing — proxy.ts may not be running").not.toBe("");
  for (const directive of [
    "default-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
    "strict-dynamic",
  ]) {
    expect(csp, `CSP must contain: ${directive}`).toContain(directive);
  }
  // Every response must carry a fresh nonce in script-src. If proxy regresses
  // to a static script-src, this match will fail.
  expect(csp, "script-src must include a per-request nonce").toMatch(
    /script-src[^;]*'nonce-[^']+'/,
  );

  // Hard-stop on common foot-guns: do not allow these in prod CSP.
  // CI runs against `next start` (see playwright.config.ts), so these
  // assertions exercise the real prod headers.
  if (process.env.CI) {
    expect(csp, "CSP must not allow 'unsafe-eval' in prod").not.toContain("'unsafe-eval'");
    expect(csp, "script-src must not be widened with 'unsafe-inline'").not.toMatch(
      /script-src[^;]*'unsafe-inline'/,
    );
    expect(csp, "script-src must not contain wildcard").not.toMatch(/script-src[^;]*\*/);
  }

  // Next.js leak — make sure we keep `poweredByHeader: false`.
  expect(headers["x-powered-by"], "x-powered-by must not leak Next.js").toBeUndefined();
});
