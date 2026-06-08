// Generic JWT-cookie verifier — the default auth provider for this template.
//
// Why generic: any IdP that issues RS256 JWTs and exposes a JWKS endpoint
// (Auth0, Clerk, Cognito, Firebase, Keycloak, Supabase, self-hosted issuers)
// drops in by changing AUTH_JWT_ISSUER / _AUDIENCE / _JWKS_URL. No SDK swap.
//
// Why jose (not aws-jwt-verify): runs identically in Node and Edge runtimes,
// has no provider-specific assumptions, and ships its own JWKS cache.
//
// Token shape: signed JWT in an httpOnly cookie. `jose` checks signature,
// `iss`, `aud`, and `exp`. We DO NOT support immediate revocation — short exp
// (15m suggested) + refresh is the standard SPA pattern. If you need instant
// session kill, swap this provider for a session-store implementation.
//
// TODO(template): if your IdP uses HS256 instead of RS256, replace
// `createRemoteJWKSet` with `new TextEncoder().encode(secret)` and use
// `jwtVerify(token, secretKey, { ... })`.

import { createRemoteJWKSet, type JWTPayload, jwtVerify } from "jose";

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getJwks(jwksUrl: string) {
  if (jwks) return jwks;
  jwks = createRemoteJWKSet(new URL(jwksUrl), {
    // jose caches keys for cacheMaxAge and refetches on miss. Defaults are
    // sensible for cold-start Lambda — don't tune unless you see JWKS pressure.
  });
  return jwks;
}

export type AuthJwtConfig = {
  issuer: string;
  audience: string;
  jwksUrl: string;
  /** JWT claim that carries role/group membership. Defaults to "roles". */
  rolesClaim?: string;
};

export type VerifiedJwt = JWTPayload & {
  sub: string;
};

export async function verifyJwt(token: string, config: AuthJwtConfig): Promise<VerifiedJwt> {
  const { payload } = await jwtVerify(token, getJwks(config.jwksUrl), {
    issuer: config.issuer,
    audience: config.audience,
  });
  if (typeof payload.sub !== "string" || payload.sub.length === 0) {
    throw new Error("jwt missing sub claim");
  }
  return payload as VerifiedJwt;
}

export function extractRoles(payload: JWTPayload, rolesClaim: string): readonly string[] {
  const raw = payload[rolesClaim];
  if (!Array.isArray(raw)) return [];
  return raw.filter((r): r is string => typeof r === "string");
}
