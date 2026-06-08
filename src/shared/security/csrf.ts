import { env } from "@/shared/config/env";
import { serverEnv } from "@/shared/config/serverEnv";

// Same-origin check for state-changing requests.
//
// Why: Server Actions already get this check from Next, but Route Handlers
// (src/app/api/**) don't. AI-generated Route Handlers that mutate data are easy
// to publish without CSRF protection, so proxy.ts enforces it at the edge.
//
// Allowlist is computed once per process: the public app URL plus any extras
// supplied via CSRF_ALLOWED_ORIGINS (comma-separated). Add origins for partner
// sites that legitimately POST cross-origin (e.g. embedded forms).
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const allowed = (() => {
  const list = new Set<string>([env.NEXT_PUBLIC_APP_URL]);
  for (const raw of serverEnv.CSRF_ALLOWED_ORIGINS.split(",")) {
    const trimmed = raw.trim();
    if (trimmed) list.add(trimmed);
  }
  return list;
})();

function originOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export function isAllowedOrigin(origin: string): boolean {
  for (const candidate of allowed) {
    const candidateOrigin = originOf(candidate);
    if (candidateOrigin && candidateOrigin === origin) return true;
  }
  return false;
}

export type CsrfCheck = { ok: true } | { ok: false; reason: "missing-origin" | "bad-origin" };

export function checkCsrf(method: string, headers: Headers): CsrfCheck {
  if (!UNSAFE_METHODS.has(method.toUpperCase())) return { ok: true };

  // Prefer Origin header (set by browsers on cross-origin POST). Fall back to
  // Referer for older clients. Server-to-server callers MUST send Origin.
  const candidate = headers.get("origin") ?? headers.get("referer");
  const origin = originOf(candidate);
  if (!origin) return { ok: false, reason: "missing-origin" };
  if (!isAllowedOrigin(origin)) return { ok: false, reason: "bad-origin" };
  return { ok: true };
}
