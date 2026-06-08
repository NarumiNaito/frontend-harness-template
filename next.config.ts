import { PHASE_PRODUCTION_BUILD } from "next/constants";
import withBundleAnalyzer from "@next/bundle-analyzer";
import { withSentryConfig } from "@sentry/nextjs";
import type { NextConfig } from "next";

// Next.js loads this file at startup. To run code only during `next build`
// (not `next dev` / `next start` / typecheck), use the factory form below
// and check `phase === PHASE_PRODUCTION_BUILD`. process.env.NEXT_PHASE is
// not reliably populated when the config module is first evaluated, so the
// phase argument is the authoritative signal.
//
// See node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/index.md
export default (phase: string) => {
  // Storybook (via @storybook/nextjs-vite) also evaluates this config under
  // PHASE_PRODUCTION_BUILD when running `storybook build`, but it doesn't
  // actually need Upstash / auth env vars to render stories. Skip the guards
  // when STORYBOOK=true so `pnpm run verify` (which builds Storybook) works
  // out of the box without forcing every developer to provision env vars
  // locally. Real production deploys still hit `next build`, not Storybook.
  const isStorybookBuild = process.env.STORYBOOK === "true";
  if (phase === PHASE_PRODUCTION_BUILD && !isStorybookBuild) {
    runProductionBuildGuards();
  }

  const bundleAnalyzer = withBundleAnalyzer({
    enabled: process.env.ANALYZE === "true",
  });

  // CSP is intentionally NOT set here.
  // It's built per-request in src/proxy.ts with a fresh nonce so we can move off
  // 'unsafe-inline' for scripts (nonce + strict-dynamic). Static headers below
  // are the response headers that are safe to lock at build time.
  const nextConfig: NextConfig = {
    reactStrictMode: true,
    poweredByHeader: false,
    productionBrowserSourceMaps: false,
    typedRoutes: true,
    experimental: {
      typedEnv: true,
    },
    images: {
      formats: ["image/avif", "image/webp"],
      remotePatterns: [],
    },
    async headers() {
      return [
        {
          source: "/(.*)",
          headers: [
            { key: "X-Frame-Options", value: "DENY" },
            { key: "X-Content-Type-Options", value: "nosniff" },
            { key: "X-DNS-Prefetch-Control", value: "on" },
            { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
            {
              key: "Permissions-Policy",
              value: "camera=(), microphone=(), geolocation=()",
            },
            {
              key: "Strict-Transport-Security",
              value: "max-age=63072000; includeSubDomains; preload",
            },
            // Content-Security-Policy is set per-request in src/proxy.ts (nonce-based).
          ],
        },
      ];
    },
  };

  // withSentryConfig wraps the Next config to:
  //   - inject the Sentry client/server/edge entry hooks at build time
  //   - tunnel client-side error events through /monitoring (helps with ad blockers)
  //   - upload source maps to Sentry when SENTRY_AUTH_TOKEN is set
  // Wrapping is a no-op when SENTRY_DSN / SENTRY_AUTH_TOKEN are unset — safe in dev.
  return withSentryConfig(bundleAnalyzer(nextConfig), {
    org: process.env.SENTRY_ORG,
    project: process.env.SENTRY_PROJECT,
    authToken: process.env.SENTRY_AUTH_TOKEN,
    tunnelRoute: "/monitoring",
    silent: !process.env.CI,
    // Skip source-map upload entirely when no auth token is configured.
    // Without this, `next build` tries to upload and warns loudly even in CI.
    sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  });
};

// Production-build invariants. Throw to fail the build (catastrophic regressions),
// warn for missing telemetry (operational regressions).
function runProductionBuildGuards() {
  // Rate-limit: in-memory bucket is per-Lambda. In production that means every
  // cold-started instance starts with a fresh counter, which is not a real
  // defense. Force the team to swap to Upstash before shipping.
  const allowInMemory = process.env.ALLOW_INMEMORY_RATELIMIT === "true";
  const hasUpstash = !!process.env.UPSTASH_REDIS_REST_URL && !!process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!hasUpstash && !allowInMemory) {
    throw new Error(
      "[next.config] UPSTASH_REDIS_REST_URL / _TOKEN must be set for production builds. " +
        "In-memory rate limit in src/shared/security/rateLimit.ts is per-Lambda and not a real defense. " +
        "Set ALLOW_INMEMORY_RATELIMIT=true to bypass intentionally (e.g. CI build verification).",
    );
  }

  // Auth: requireAuth() reads its config from these vars. Missing them in
  // production means every request fails closed with `unauthenticated`, which
  // is fail-safe but almost certainly a misconfigured deploy.
  //
  // TODO(template): if you swap the default jwt-cookie provider for a
  // session-store impl (or use HS256), update this guard to check the env vars
  // that provider needs instead.
  const hasAuth =
    !!process.env.AUTH_JWT_ISSUER &&
    !!process.env.AUTH_JWT_AUDIENCE &&
    !!process.env.AUTH_JWT_JWKS_URL;
  if (!hasAuth) {
    throw new Error(
      "[next.config] AUTH_JWT_ISSUER / AUTH_JWT_AUDIENCE / AUTH_JWT_JWKS_URL must be set for " +
        "production builds. Without them, requireAuth() throws on every call. " +
        "Wire up an IdP that issues RS256 JWTs + JWKS (Auth0 / Clerk / Cognito / Firebase / " +
        "Keycloak / Supabase / self-hosted), or replace src/shared/auth/requireAuth.ts.",
    );
  }

  // CSP report endpoint: missing report-uri means we never learn when a new
  // dependency violates CSP and silently breaks the page. Warn only — not
  // every team has a CSP collector wired up day 1, and breaking the build over
  // telemetry would punish the wrong people.
  if (!process.env.CSP_REPORT_URI) {
    // eslint-disable-next-line no-console
    console.warn(
      "[next.config] CSP_REPORT_URI is not set — CSP violations will not be reported anywhere. " +
        "Point this at a Sentry security report URL " +
        "(https://<region>.sentry.io/api/<project>/security/?sentry_key=<key>) or any other collector.",
    );
  }

  // Sentry DSN: error tracking helps you find what users hit; without it Sentry
  // is a no-op. Warn so a misconfigured deploy is visible in build logs.
  if (!process.env.SENTRY_DSN) {
    // eslint-disable-next-line no-console
    console.warn(
      "[next.config] SENTRY_DSN is not set — server-side errors will only be logged to stdout / CloudWatch.",
    );
  }
}
