import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { serverEnv } from "@/shared/config/serverEnv";
import { buildCsp, CSP_REPORT_TO_GROUP, generateNonce } from "@/shared/security/csp";
import { checkCsrf } from "@/shared/security/csrf";
import { clientKey, consume } from "@/shared/security/rateLimit";

// Next.js 16: this file is `proxy.ts` (renamed from `middleware.ts`).
// Runs at the edge before every matched request completes. Keep it lean:
//   1. CSRF Origin check on mutations (Route Handlers don't get Next's built-in
//      Server Action protection)
//   2. Rate limit on mutations (Upstash when UPSTASH_REDIS_REST_URL/_TOKEN are
//      set, in-memory fallback otherwise — see src/shared/security/rateLimit.ts)
//   3. CSP with per-request nonce (HTML only — proxy matcher skips static assets)
//   4. x-request-id stamp for log correlation
const REQUEST_ID_HEADER = "x-request-id";
const NONCE_HEADER = "x-nonce";

// Per-IP mutation budget. Tune once real traffic shapes the baseline.
const MUTATION_LIMIT = { limit: 20, windowMs: 10_000 };

// Build the Reporting-Endpoints / Report-To headers once at module load.
// Browsers cache the Reporting-Endpoints registration per origin, so a stable
// value is fine (and cheaper than recomputing per request).
const reportUri = serverEnv.CSP_REPORT_URI;
const REPORTING_ENDPOINTS = reportUri ? `${CSP_REPORT_TO_GROUP}="${reportUri}"` : "";
const REPORT_TO_LEGACY = reportUri
  ? JSON.stringify({
      group: CSP_REPORT_TO_GROUP,
      max_age: 10_886_400,
      endpoints: [{ url: reportUri }],
    })
  : "";

export async function proxy(request: NextRequest) {
  const method = request.method.toUpperCase();
  const pathname = request.nextUrl.pathname;

  // 1) CSRF: same-origin gate for state-changing requests.
  const csrf = checkCsrf(method, request.headers);
  if (!csrf.ok) {
    return new NextResponse(`forbidden: ${csrf.reason}`, { status: 403 });
  }

  // 2) Rate limit: only mutations. GETs run hot for streaming and SSR.
  if (method !== "GET" && method !== "HEAD") {
    const key = await clientKey(request.headers);
    const result = await consume(`${key}:${method}`, MUTATION_LIMIT);
    if (!result.allowed) {
      return new NextResponse("too many requests", {
        status: 429,
        headers: { "Retry-After": String(result.retryAfterSeconds) },
      });
    }
  }

  // 3) Per-request CSP nonce. Only HTML routes need it; api/* and assets are
  // excluded via the matcher below, but double-check for safety here too.
  const isApi = pathname.startsWith("/api/");
  const nonce = isApi ? "" : generateNonce();
  const csp = isApi ? "" : buildCsp(nonce, reportUri);

  // 4) Request-id propagation.
  const requestId = request.headers.get(REQUEST_ID_HEADER) ?? crypto.randomUUID();

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(REQUEST_ID_HEADER, requestId);
  if (nonce) requestHeaders.set(NONCE_HEADER, nonce);
  if (csp) requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(REQUEST_ID_HEADER, requestId);
  if (csp) response.headers.set("Content-Security-Policy", csp);
  // Reporting endpoints — emitted alongside CSP so the browser knows where to
  // POST violations. Set both the new (`Reporting-Endpoints`) and legacy
  // (`Report-To`) headers; Safari only honors the legacy one as of writing.
  if (csp && REPORTING_ENDPOINTS) {
    response.headers.set("Reporting-Endpoints", REPORTING_ENDPOINTS);
    response.headers.set("Report-To", REPORT_TO_LEGACY);
  }
  return response;
}

export const config = {
  // Include /api so CSRF + rate limit run on API mutations. Skip static assets
  // and Next internals — those don't need CSP/CSRF/rate-limit and would only
  // add edge latency.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
