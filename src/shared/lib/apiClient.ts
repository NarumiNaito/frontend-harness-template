import { env } from "@/shared/config/env";
import { AppError } from "@/shared/errors/AppError";

// Maximum number of characters of an upstream error body kept for debugging.
// Anything longer is truncated. The logger also redacts `err.body` (see logger.ts)
// so even within this limit, secrets/PII are masked before reaching CloudWatch.
const ERROR_BODY_PREVIEW_CHARS = 512;

export class ApiError extends AppError {
  override name = "ApiError";
  constructor(
    public status: number,
    message: string,
    /**
     * Truncated text preview of the upstream error response, NOT the parsed JSON.
     * Kept short and string-typed so structured PII / tokens are harder to round-trip
     * into logs untouched. Loggers further redact this via `err.body`.
     */
    public body?: string,
  ) {
    super(message);
  }
}

export class SsrfBlockedError extends AppError {
  override name = "SsrfBlockedError";
  constructor(reason: string) {
    super(`blocked external fetch: ${reason}`);
  }
}

type RequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
};

// SSRF guard for external URLs is server-only (fetchGuard imports "server-only").
// Lazily resolved so this module stays safe to import from Client Components.
type ServerFetchGuard = (url: URL) => Promise<{ ok: true } | { ok: false; reason: string }>;
let guardCache: ServerFetchGuard | null = null;
async function getServerFetchGuard(): Promise<ServerFetchGuard> {
  if (guardCache) return guardCache;
  const mod = await import("@/shared/security/fetchGuard");
  guardCache = mod.assertExternalFetchAllowed;
  return guardCache;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers, ...rest } = options;
  const isAbsolute = /^https?:\/\//i.test(path);
  const url = isAbsolute ? path : `${env.NEXT_PUBLIC_API_URL}${path}`;

  // SSRF defense: any server-side fetch to an absolute URL is checked against
  // the ALLOWED_FETCH_HOSTS allowlist + private-IP block. Skipped client-side
  // (browser CORS owns that threat model) and skipped for relative paths
  // resolved against NEXT_PUBLIC_API_URL (our own backend).
  if (isAbsolute && typeof window === "undefined") {
    const parsed = (() => {
      try {
        return new URL(path);
      } catch {
        return null;
      }
    })();
    if (!parsed) throw new SsrfBlockedError(`malformed URL: ${path}`);
    const guard = await getServerFetchGuard();
    const verdict = await guard(parsed);
    if (!verdict.ok) throw new SsrfBlockedError(verdict.reason);
  }

  const response = await fetch(url, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    // Read as text + truncate. Avoid `.json()` here: the upstream may return HTML
    // (502 from a proxy, etc.) and parsing the structured object straight into the
    // error means deep fields slip past logger redaction.
    const raw = await response.text().catch(() => "");
    const preview =
      raw.length > ERROR_BODY_PREVIEW_CHARS ? `${raw.slice(0, ERROR_BODY_PREVIEW_CHARS)}…` : raw;
    throw new ApiError(response.status, response.statusText, preview || undefined);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
