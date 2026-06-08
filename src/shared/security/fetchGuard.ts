import "server-only";

import { promises as dns } from "node:dns";

import { serverEnv } from "@/shared/config/serverEnv";

// SSRF defense for server-side external fetches.
//
// Threat model: AI-generated code passes a user-controlled URL into apiFetch
// (e.g. "import an avatar from this URL"). On the server, that fetch can reach
// internal IPs (metadata service, internal databases, admin panels). The browser
// can't do that — so this guard is server-only.
//
// Policy (defense in depth):
//   1. Hostnames must be on the ALLOWED_FETCH_HOSTS allowlist (exact match).
//   2. IP-literal hostnames are checked directly against private ranges (IPv4 + IPv6).
//   3. DNS-name hostnames are resolved via `dns.lookup(host, { all: true })` and
//      EVERY returned address is checked against the private ranges. This blocks
//      DNS rebinding attacks where a public-looking name maps to 127.0.0.1 /
//      169.254.169.254 / RFC1918.
//
// Residual risk (TOCTOU): an attacker who controls a DNS record can return a
// public IP to our `dns.lookup` and then flip the record before `fetch` resolves
// it. Closing this gap requires resolving the IP here AND passing the IP to
// `fetch` directly (not the hostname), which breaks Host headers / TLS SNI for
// most upstreams. Accept the residual risk; it is much narrower than no DNS
// check at all.

const PRIVATE_IPV4_RANGES: ReadonlyArray<(octets: number[]) => boolean> = [
  (o) => o[0] === 10,
  (o) => o[0] === 127,
  (o) => o[0] === 0,
  (o) => o[0] === 169 && o[1] === 254, // link-local + AWS metadata
  (o) => o[0] === 172 && o[1]! >= 16 && o[1]! <= 31,
  (o) => o[0] === 192 && o[1] === 168,
  (o) => o[0] === 100 && o[1]! >= 64 && o[1]! <= 127, // CGNAT
  (o) => o[0]! >= 224, // multicast + reserved
];

function isPrivateIpv4(host: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  const octets = match.slice(1, 5).map(Number);
  if (octets.some((o) => o < 0 || o > 255)) return true; // malformed → reject
  return PRIVATE_IPV4_RANGES.some((test) => test(octets));
}

function isPrivateIpv6(host: string): boolean {
  // Strip brackets URL parser leaves on IPv6 literals.
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "::1" || h === "::") return true; // loopback + unspecified
  if (h.startsWith("fc") || h.startsWith("fd")) return true; // unique local fc00::/7
  if (h.startsWith("fe80:")) return true; // link-local
  if (h.startsWith("ff")) return true; // multicast
  // IPv4-mapped IPv6 (::ffff:a.b.c.d) — extract the embedded v4 and re-check.
  const mapped = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(h);
  if (mapped) return isPrivateIpv4(mapped[1]!);
  return false;
}

const allowedHosts = (() => {
  const list = serverEnv.ALLOWED_FETCH_HOSTS.split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return new Set(list);
})();

export type FetchGuardResult = { ok: true } | { ok: false; reason: string };

// IP-literal regex: distinguish "looks like a number" from "is a DNS name we
// must resolve". IPv6 literals come bracketed from URL.hostname so we strip
// brackets before testing.
const IPV4_LITERAL = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const looksLikeIpLiteral = (host: string) =>
  IPV4_LITERAL.test(host) || host.includes(":") || /^\[.+\]$/.test(host);

async function resolvesToPrivate(host: string): Promise<FetchGuardResult> {
  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await dns.lookup(host, { all: true });
  } catch (err) {
    // Fail closed: if we cannot determine the IP, we cannot prove it is safe.
    return { ok: false, reason: `DNS lookup failed for ${host}: ${(err as Error).message}` };
  }
  for (const { address, family } of addresses) {
    if (family === 4 && isPrivateIpv4(address)) {
      return { ok: false, reason: `host ${host} resolves to private IPv4: ${address}` };
    }
    if (family === 6 && isPrivateIpv6(address)) {
      return { ok: false, reason: `host ${host} resolves to private IPv6: ${address}` };
    }
  }
  return { ok: true };
}

export async function assertExternalFetchAllowed(url: URL): Promise<FetchGuardResult> {
  const host = url.hostname.toLowerCase();

  // 1) Literal IP fast-path — block private/loopback/link-local immediately.
  if (isPrivateIpv4(host) || isPrivateIpv6(host)) {
    return { ok: false, reason: `private/loopback host blocked: ${host}` };
  }

  // 2) Allowlist gate — exact hostname match, evaluated before DNS so a totally
  //    unauthorized name short-circuits without a network round-trip.
  if (allowedHosts.size === 0) {
    return {
      ok: false,
      reason: `no external hosts allowlisted (ALLOWED_FETCH_HOSTS is empty); blocked: ${host}`,
    };
  }

  if (!allowedHosts.has(host)) {
    return { ok: false, reason: `host not in ALLOWED_FETCH_HOSTS: ${host}` };
  }

  // 3) DNS rebinding gate — for DNS names (not IP literals), resolve and check
  //    EVERY returned address. Skipped for IP literals (already handled in step 1).
  if (!looksLikeIpLiteral(host)) {
    const dnsCheck = await resolvesToPrivate(host);
    if (!dnsCheck.ok) return dnsCheck;
  }

  return { ok: true };
}
