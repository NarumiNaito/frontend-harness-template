// Edge-safe rate limiter used by proxy.ts on mutation requests.
//
// Two backends — chosen automatically at module load:
//
//   1. **Upstash** (production) — when UPSTASH_REDIS_REST_URL +
//      UPSTASH_REDIS_REST_TOKEN are set. Sliding-window over Redis, so the
//      counter is shared across every Lambda / Edge instance. This is the
//      only mode that gives a real defense at scale.
//
//   2. **In-memory** (dev / CI build verification) — fallback when Upstash
//      env vars are not set. State is per-instance, so it is NOT a defense
//      in any multi-instance deployment. next.config.ts blocks production
//      builds without Upstash unless ALLOW_INMEMORY_RATELIMIT=true is set.
//
// Both backends share the same async consume() contract so proxy.ts doesn't
// care which one is active.

import type { Ratelimit as UpstashRatelimit } from "@upstash/ratelimit";

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

export type RateLimitOptions = {
  /** Maximum requests within `windowMs`. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
};

// ──────────────────────────────────────────────────────────────────────────────
// Backend selection — runs once at module load.
// ──────────────────────────────────────────────────────────────────────────────

const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
const useUpstash = !!upstashUrl && !!upstashToken;

// Per-(limit, windowMs) Upstash limiter cache. Ratelimit instances bind to a
// fixed window at construction, so we lazy-create one per unique limit shape
// the app uses. In practice this map stays tiny (1–2 entries).
const upstashLimiters = new Map<string, UpstashRatelimit>();

async function getUpstashLimiter(options: RateLimitOptions): Promise<UpstashRatelimit> {
  const key = `${options.limit}:${options.windowMs}`;
  const cached = upstashLimiters.get(key);
  if (cached) return cached;

  // Dynamic import so the in-memory path doesn't pull Upstash code into the
  // edge bundle when env vars are unset.
  const [{ Ratelimit }, { Redis }] = await Promise.all([
    import("@upstash/ratelimit"),
    import("@upstash/redis"),
  ]);

  const limiter = new Ratelimit({
    redis: new Redis({ url: upstashUrl!, token: upstashToken! }),
    limiter: Ratelimit.slidingWindow(options.limit, `${options.windowMs} ms`),
    // Records latency / hit-rate to Upstash analytics so you can tune limits
    // without instrumenting the app. Free tier includes basic analytics.
    analytics: true,
    // Prefix keeps app counters from colliding with other Upstash users of
    // the same DB (e.g. session cache).
    prefix: "rl",
  });

  upstashLimiters.set(key, limiter);
  return limiter;
}

// ──────────────────────────────────────────────────────────────────────────────
// In-memory backend (fallback).
// ──────────────────────────────────────────────────────────────────────────────

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

// Sweep stale buckets so the map doesn't grow unbounded. Runs lazily on each
// consume() call rather than via setInterval (which doesn't survive edge runtime).
function gc(now: number) {
  if (buckets.size < 1000) return;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt < now) buckets.delete(key);
  }
}

function consumeInMemory(key: string, options: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  gc(now);

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + options.windowMs });
    return { allowed: true, remaining: options.limit - 1, retryAfterSeconds: 0 };
  }

  if (bucket.count >= options.limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }

  bucket.count += 1;
  return {
    allowed: true,
    remaining: options.limit - bucket.count,
    retryAfterSeconds: 0,
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Public API.
// ──────────────────────────────────────────────────────────────────────────────

export async function consume(key: string, options: RateLimitOptions): Promise<RateLimitResult> {
  if (useUpstash) {
    try {
      const limiter = await getUpstashLimiter(options);
      const result = await limiter.limit(key);
      const retryAfterSeconds = result.success
        ? 0
        : Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));
      return {
        allowed: result.success,
        remaining: Math.max(0, result.remaining),
        retryAfterSeconds,
      };
    } catch {
      // Upstash transient failure (network / token rotation mid-deploy):
      // fail OPEN rather than locking everyone out. The alternative — fail
      // closed — means a single Upstash outage takes down the whole product.
      // Sentry will surface the error via the broader observability stack,
      // but we don't import captureError here to keep the edge bundle lean.
      return { allowed: true, remaining: options.limit, retryAfterSeconds: 0 };
    }
  }
  return consumeInMemory(key, options);
}

// Extract a stable client identifier for limiter keys.
// Order of preference:
//   1. Verified JWT `sub` from the auth cookie (true per-user bucket).
//      This avoids false 429s when many users share a NAT/CGNAT IP.
//   2. First IP in `x-forwarded-for` — accurate behind well-known proxies
//      (ALB, CloudFront). Behind unknown chains it can be spoofed.
//   3. `x-real-ip` fallback.
//   4. "anonymous" sentinel for traffic that has no identifying header.
//
// JWT verification is async (JWKS fetch on cold start) so this function is
// async too. Callers in proxy.ts already await `consume()`, so adding one
// more await is fine.
export async function clientKey(headers: Headers): Promise<string> {
  const userId = await tryReadVerifiedUserId(headers);
  if (userId) return `u:${userId}`;
  const fwd = headers.get("x-forwarded-for");
  if (fwd) return `ip:${fwd.split(",")[0]!.trim()}`;
  const real = headers.get("x-real-ip");
  if (real) return `ip:${real}`;
  return "anonymous";
}

// Best-effort cookie parser — Headers#get("cookie") returns the raw header
// (semicolon-separated name=value pairs).
function readCookie(headers: Headers, name: string): string | null {
  const raw = headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return null;
}

async function tryReadVerifiedUserId(headers: Headers): Promise<string | null> {
  // Read env directly: this module also runs in the edge runtime via proxy.ts,
  // where the server-only sentinel + Node-only imports of serverEnv would
  // explode. process.env access works in both runtimes.
  const cookieName = process.env.AUTH_COOKIE_NAME ?? "session";
  const token = readCookie(headers, cookieName);
  if (!token) return null;
  const issuer = process.env.AUTH_JWT_ISSUER;
  const audience = process.env.AUTH_JWT_AUDIENCE;
  const jwksUrl = process.env.AUTH_JWT_JWKS_URL;
  if (!issuer || !audience || !jwksUrl) return null;

  try {
    const { verifyJwt } = await import("@/shared/auth/jwtCookie");
    const payload = await verifyJwt(token, { issuer, audience, jwksUrl });
    return payload.sub;
  } catch {
    // Don't surface verification failures — falling back to IP is the right
    // behavior for forged / expired tokens.
    return null;
  }
}
