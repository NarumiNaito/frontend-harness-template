import pino from "pino";

// Single application log sink. Use everywhere instead of bare console.*.
//
// Runtime split is handled automatically by pino:
//   - Node (RSC / Server Action / Route Handler / proxy.ts on Amplify Lambda)
//     → structured JSON to stdout → CloudWatch picks it up as queryable fields.
//   - Browser (via pino's "browser" package.json export)
//     → emits objects to console.* for devtools.
//
// Conventions (pino's API — different from console.*):
//   logger.info("user logged in")
//   logger.info({ userId, plan }, "user logged in")          ← prefer this
//   logger.error({ err }, "checkout failed")                 ← pino auto-serializes Error
//
// For request correlation, create a child logger once per request:
//   const log = logger.child({ requestId });
const isProd = process.env.NODE_ENV === "production";
const isServer = typeof window === "undefined";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? (isProd ? "info" : "debug"),

  // Mask sensitive fields anywhere in the log object. Add to this list as schemas grow.
  // Two categories:
  //   - secrets (tokens / passwords / cookies) — leaking these is an incident
  //   - PII (email / phone / address / IP) — leaking these is a GDPR / 個人情報保護法 issue
  // Upstream API responses are redacted by path (`err.body`, `*.body`) because
  // ApiError stores the raw response — see apiClient.ts.
  redact: {
    paths: [
      // Secrets
      "password",
      "*.password",
      "token",
      "*.token",
      "accessToken",
      "*.accessToken",
      "refreshToken",
      "*.refreshToken",
      "apiKey",
      "*.apiKey",
      "secret",
      "*.secret",
      "authorization",
      "*.authorization",
      "cookie",
      "*.cookie",
      "set-cookie",
      "*.set-cookie",
      "req.headers.authorization",
      "req.headers.cookie",
      "req.headers['set-cookie']",
      // PII
      "email",
      "*.email",
      "phone",
      "*.phone",
      "phoneNumber",
      "*.phoneNumber",
      "address",
      "*.address",
      "ip",
      "*.ip",
      "ipAddress",
      "*.ipAddress",
      "ssn",
      "*.ssn",
      // Upstream response bodies attached to ApiError — may contain anything.
      "err.body",
      "err.cause.body",
      "*.body",
    ],
    censor: "[REDACTED]",
    remove: false,
  },

  // Default fields attached to every log line — useful for filtering in CloudWatch.
  base: {
    env: process.env.NODE_ENV,
  },

  // Pretty-print in local dev only. In production (Amplify Lambda) keep raw JSON
  // so CloudWatch Logs Insights can parse fields. pino-pretty uses worker_threads
  // which is fine for `next dev` but not guaranteed in restricted runtimes.
  ...(!isProd &&
    isServer && {
      transport: { target: "pino-pretty", options: { colorize: true, singleLine: false } },
    }),

  // Browser shim: emit structured objects so devtools can expand them.
  browser: { asObject: true },
});

// Server-side helper: pulls the proxy-issued x-request-id and returns a child logger
// scoped to this request. Use from RSC / Server Actions / Route Handlers so every
// log line in a request is joinable in CloudWatch.
//
//   const log = await getRequestLogger();
//   log.info({ userId }, "handling /api/things");
export async function getRequestLogger() {
  const { headers } = await import("next/headers");
  const requestId = (await headers()).get("x-request-id") ?? undefined;
  return logger.child({ requestId });
}
