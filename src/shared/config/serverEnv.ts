import "server-only";

import { z } from "zod";

// Server-only env. Importing this file from a Client Component fails at build time
// thanks to the "server-only" sentinel above.
//
// Add new server secrets here — NEVER prefix with NEXT_PUBLIC_, otherwise they leak to the bundle.
const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).optional(),
  // Comma-separated allowed origins for CSRF check in proxy.ts (in addition to NEXT_PUBLIC_APP_URL).
  CSRF_ALLOWED_ORIGINS: z.string().default(""),
  // CSP violation reporting endpoint. Point to a Sentry security report URL
  // (https://<region>.sentry.io/api/<project-id>/security/?sentry_key=<public-key>)
  // or any other collector. Required in production — without it we never learn
  // when a new CDN / font / analytics dependency violates CSP.
  CSP_REPORT_URI: z.string().url().optional(),
  // Comma-separated host allowlist for `apiFetch` server-side external calls (SSRF defense).
  // Empty list ⇒ all external hosts are blocked. Internal calls via NEXT_PUBLIC_API_URL bypass this.
  ALLOWED_FETCH_HOSTS: z.string().default(""),
  // Upstash Redis for production rate limiting. Build-time guard in next.config.ts
  // refuses to ship without these unless ALLOW_INMEMORY_RATELIMIT=true is set.
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
  // Auth (generic JWT-cookie provider) — required in production.
  // Build-time guard in next.config.ts refuses production builds without these
  // so a misconfigured deploy cannot ship with auth disabled.
  // Works with any IdP issuing RS256 JWTs + JWKS endpoint (Auth0 / Clerk /
  // Cognito / Firebase / Keycloak / Supabase / self-hosted).
  //   AUTH_JWT_ISSUER     = expected `iss` claim
  //   AUTH_JWT_AUDIENCE   = expected `aud` claim
  //   AUTH_JWT_JWKS_URL   = public keys endpoint
  //   AUTH_COOKIE_NAME    = httpOnly cookie name holding the JWT (default "session")
  //   AUTH_ROLES_CLAIM    = JWT claim carrying role/group array (default "roles")
  AUTH_JWT_ISSUER: z.string().min(1).optional(),
  AUTH_JWT_AUDIENCE: z.string().min(1).optional(),
  AUTH_JWT_JWKS_URL: z.string().url().optional(),
  AUTH_COOKIE_NAME: z.string().default("session"),
  AUTH_ROLES_CLAIM: z.string().default("roles"),
  // Sentry server DSN (separate from NEXT_PUBLIC_SENTRY_DSN for the client).
  // Leave unset in dev. CSP `connect-src` is widened automatically when the DSN
  // is present (see csp.ts).
  SENTRY_DSN: z.string().url().optional(),
  // Sentry source map upload — used only at build time (next.config.ts wraps with
  // withSentryConfig). Safe to leave empty in dev / CI smoke builds.
  SENTRY_ORG: z.string().min(1).optional(),
  SENTRY_PROJECT: z.string().min(1).optional(),
  SENTRY_AUTH_TOKEN: z.string().min(1).optional(),
  // Uncomment as you wire them up, and mirror in .env.example.
  // DATABASE_URL: z.string().url(),
});

const parsed = serverEnvSchema.safeParse({
  NODE_ENV: process.env.NODE_ENV,
  LOG_LEVEL: process.env.LOG_LEVEL,
  CSRF_ALLOWED_ORIGINS: process.env.CSRF_ALLOWED_ORIGINS,
  CSP_REPORT_URI: process.env.CSP_REPORT_URI,
  ALLOWED_FETCH_HOSTS: process.env.ALLOWED_FETCH_HOSTS,
  UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
  UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
  AUTH_JWT_ISSUER: process.env.AUTH_JWT_ISSUER,
  AUTH_JWT_AUDIENCE: process.env.AUTH_JWT_AUDIENCE,
  AUTH_JWT_JWKS_URL: process.env.AUTH_JWT_JWKS_URL,
  AUTH_COOKIE_NAME: process.env.AUTH_COOKIE_NAME,
  AUTH_ROLES_CLAIM: process.env.AUTH_ROLES_CLAIM,
  SENTRY_DSN: process.env.SENTRY_DSN,
  SENTRY_ORG: process.env.SENTRY_ORG,
  SENTRY_PROJECT: process.env.SENTRY_PROJECT,
  SENTRY_AUTH_TOKEN: process.env.SENTRY_AUTH_TOKEN,
  // DATABASE_URL: process.env.DATABASE_URL,
});

if (!parsed.success) {
  // Boot-time validation failure. Cannot use logger — logger may sit downstream.
  // eslint-disable-next-line no-console
  console.error("Invalid server environment variables:", parsed.error.flatten().fieldErrors);
  throw new Error("Invalid server environment variables. See .env.example.");
}

export const serverEnv = parsed.data;
