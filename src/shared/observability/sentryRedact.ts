// Pre-send redactor for Sentry events.
//
// `sendDefaultPii: false` already disables most PII collection, but Sentry can
// still pick up sensitive fields through manually-added context, breadcrumbs,
// or request data attached by integrations. This function is the last gate
// before an event leaves the process.
//
// Mirrors the logger's redact policy (logger.ts) so the two sinks agree on
// what counts as sensitive.

import type { ErrorEvent } from "@sentry/nextjs";

const SENSITIVE_HEADER_NAMES = new Set([
  "cookie",
  "set-cookie",
  "authorization",
  "x-amz-security-token",
  "x-api-key",
]);

const SENSITIVE_KEYS = new Set([
  "password",
  "token",
  "accessToken",
  "refreshToken",
  "apiKey",
  "secret",
  "authorization",
  "cookie",
  "set-cookie",
  "email",
  "phone",
  "phoneNumber",
  "address",
  "ip",
  "ipAddress",
  "ssn",
]);

const REDACTED = "[REDACTED]";

function redactHeaders(
  headers: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!headers) return headers;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(headers)) {
    out[key] = SENSITIVE_HEADER_NAMES.has(key.toLowerCase()) ? REDACTED : value;
  }
  return out;
}

function redactObject<T>(input: T, depth = 0): T {
  if (depth > 6 || input === null || typeof input !== "object") return input;
  if (Array.isArray(input)) {
    return input.map((item) => redactObject(item, depth + 1)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(key)) {
      out[key] = REDACTED;
      continue;
    }
    out[key] = redactObject(value, depth + 1);
  }
  return out as T;
}

type RequestHeaders = NonNullable<NonNullable<ErrorEvent["request"]>["headers"]>;
type Breadcrumb = NonNullable<ErrorEvent["breadcrumbs"]>[number];

export function redactSentryEvent(event: ErrorEvent): ErrorEvent {
  if (event.request) {
    event.request = {
      ...event.request,
      headers: redactHeaders(event.request.headers) as RequestHeaders | undefined,
      cookies: undefined,
      data: undefined,
    };
  }

  if (event.user) {
    event.user = { id: event.user.id };
  }

  if (event.extra) event.extra = redactObject(event.extra);
  if (event.contexts) event.contexts = redactObject(event.contexts);
  if (event.tags) event.tags = redactObject(event.tags);

  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.map(
      (b: Breadcrumb): Breadcrumb => ({
        ...b,
        data: b.data ? (redactObject(b.data) as Breadcrumb["data"]) : b.data,
      }),
    );
  }

  return event;
}
