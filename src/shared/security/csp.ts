// Build the per-request Content-Security-Policy header.
//
// Why dynamic: nonces have to change per request to actually mitigate XSS.
// next.config.ts can only set static headers, so we build the CSP in proxy.ts
// and forward both the nonce (via x-nonce header for `headers()`) and the CSP.
//
// strict-dynamic: once a nonced script runs, it can load further scripts via
// document.createElement / appendChild without needing each to be nonced.
// This is the recommended pattern for Next App Router.
//
// style-src 'unsafe-inline' is an accepted trade-off — Next.js + Tailwind v4
// emit inline <style> tags during streaming SSR that cannot be nonced (the
// nonce is per-request but Tailwind generates styles during render). XSS risk
// is bounded by script-src being hard (no 'unsafe-inline', no 'unsafe-eval'
// in prod), so an attacker who lands a stored XSS still cannot execute JS.
//
// Reporting: when CSP_REPORT_URI is set, violations are sent to that endpoint via
// both the legacy `report-uri` directive (broad browser support) and the newer
// `report-to` directive (paired with the Reporting-Endpoints response header
// emitted by proxy.ts). Without reporting wired up, new CDN / font / analytics
// dependencies that violate CSP silently break the page.
const isDev = process.env.NODE_ENV === "development";

export const CSP_REPORT_TO_GROUP = "csp-endpoint";

// Extracts the ingest origin from a Sentry DSN so the client can post events
// to it. DSN shape: https://<key>@<host>/<projectId>. Returns null for malformed
// or absent DSNs — the caller skips adding the origin in that case.
function originFromDsn(dsn: string | undefined): string | null {
  if (!dsn) return null;
  try {
    return new URL(dsn).origin;
  } catch {
    return null;
  }
}

const SENTRY_INGEST_ORIGIN = originFromDsn(process.env.NEXT_PUBLIC_SENTRY_DSN);

export function buildCsp(nonce: string, reportUri?: string): string {
  // connect-src needs to cover any host the client posts to. 'self' covers
  // /api routes and Sentry's tunnel (/monitoring, configured in next.config.ts).
  // The direct Sentry origin is included as a fallback in case the tunnel is
  // disabled.
  const connectSrc = ["'self'"];
  if (SENTRY_INGEST_ORIGIN) connectSrc.push(SENTRY_INGEST_ORIGIN);

  const directives = [
    "default-src 'self'",
    // Scripts: nonce + strict-dynamic. unsafe-eval only in dev for Turbopack HMR.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // style-src 'unsafe-inline': forced by Tailwind v4 streaming SSR — see header comment.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    `connect-src ${connectSrc.join(" ")}`,
    "upgrade-insecure-requests",
  ];

  if (reportUri) {
    // `report-uri` is deprecated but still the only one Safari respects.
    // `report-to` is the modern replacement and works alongside it.
    directives.push(`report-uri ${reportUri}`);
    directives.push(`report-to ${CSP_REPORT_TO_GROUP}`);
  }

  return directives.join("; ");
}

// Edge-runtime-safe random nonce. crypto.randomUUID is available in both
// Edge and Node runtimes.
export function generateNonce(): string {
  return btoa(crypto.randomUUID());
}
