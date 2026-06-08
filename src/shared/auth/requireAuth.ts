import "server-only";

import { serverEnv } from "@/shared/config/serverEnv";
import { AppError } from "@/shared/errors/AppError";

// Authorization gate for Server Actions / Route Handlers / RSC.
//
// Every mutation MUST start with `await requireAuth()`. The plop `feature` /
// `route-segment` templates wire this in; do not delete the call when editing.
//
// Why: AI-generated Server Actions are easy to publish without an authz check.
// We can't lint that the body of an action calls into the database safely, so
// we instead require the first line of every action to prove an authenticated
// user / session — failure throws an AuthError that bubbles to error.tsx.
//
// Provider: generic JWT-in-cookie verified via `jose` (src/shared/auth/jwtCookie.ts).
// Drop in any IdP that issues RS256 JWTs + JWKS by setting AUTH_JWT_ISSUER /
// AUTH_JWT_AUDIENCE / AUTH_JWT_JWKS_URL. The cookie name is AUTH_COOKIE_NAME
// (default "session"). Roles come from the claim named by AUTH_ROLES_CLAIM
// (default "roles").
//
// TODO(template): if your IdP issues opaque session ids instead of JWTs, or
// you need instant revocation, replace this module's verifier call with a
// session-store lookup (Redis / DB) and remove jwtCookie.ts.
export class AuthError extends AppError {
  override name = "AuthError";
  constructor(
    message = "unauthenticated",
    public reason: "unauthenticated" | "forbidden" = "unauthenticated",
  ) {
    super(message);
  }
}

export type AuthUser = {
  id: string;
  email?: string;
  roles: readonly string[];
};

type Session = { user: AuthUser } | null;

async function readSession(): Promise<Session> {
  const { cookies } = await import("next/headers");
  const token = (await cookies()).get(serverEnv.AUTH_COOKIE_NAME)?.value;
  if (!token) return null;

  // Missing auth config in dev/test: fail loudly. Production builds are blocked
  // by next.config.ts so this branch only fires in local / CI without env set.
  if (!serverEnv.AUTH_JWT_ISSUER || !serverEnv.AUTH_JWT_AUDIENCE || !serverEnv.AUTH_JWT_JWKS_URL) {
    throw new AuthError(
      "auth is not configured — set AUTH_JWT_ISSUER / AUTH_JWT_AUDIENCE / AUTH_JWT_JWKS_URL",
      "unauthenticated",
    );
  }

  const { verifyJwt, extractRoles } = await import("@/shared/auth/jwtCookie");
  try {
    const payload = await verifyJwt(token, {
      issuer: serverEnv.AUTH_JWT_ISSUER,
      audience: serverEnv.AUTH_JWT_AUDIENCE,
      jwksUrl: serverEnv.AUTH_JWT_JWKS_URL,
    });
    const roles = extractRoles(payload, serverEnv.AUTH_ROLES_CLAIM);
    const email = typeof payload.email === "string" ? payload.email : undefined;
    return { user: { id: payload.sub, email, roles } };
  } catch {
    // Don't leak verifier internals (expired vs bad signature vs bad audience).
    // One reason fits all from the caller's perspective.
    return null;
  }
}

export async function requireAuth(): Promise<AuthUser> {
  const session = await readSession();
  if (!session) throw new AuthError("unauthenticated", "unauthenticated");
  return session.user;
}

export async function requireRole(role: string): Promise<AuthUser> {
  const user = await requireAuth();
  if (!user.roles.includes(role)) {
    throw new AuthError(`missing role: ${role}`, "forbidden");
  }
  return user;
}
