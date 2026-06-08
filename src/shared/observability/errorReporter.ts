import * as Sentry from "@sentry/nextjs";

import { logger } from "@/shared/lib/logger";

// Single entry point for shipping caught errors to external trackers.
//
// Order matters:
//   1. Local log (pino → stdout → CloudWatch) — source of truth for searchable
//      structured logs. Stays even when Sentry is offline / disabled / rate limited.
//   2. Sentry.captureException — only fires when SENTRY_DSN is set (the SDK's
//      `enabled` flag in sentry.*.config.ts gates this).
//
// Redaction happens in sentryRedact.ts as a beforeSend hook — call sites don't
// have to think about it.
export type ErrorContext = {
  /** Where the error was caught — short identifier like "checkout-page" or "POST /api/orders". */
  scope: string;
  /** Auth user id, if known. Avoid putting raw PII here. */
  userId?: string;
  /** Free-form structured context. Will be redacted by logger and sentryRedact. */
  extra?: Record<string, unknown>;
};

export function captureError(error: unknown, context: ErrorContext): void {
  logger.error(
    { err: error, scope: context.scope, userId: context.userId, ...context.extra },
    "captured error",
  );

  Sentry.captureException(error, {
    tags: { scope: context.scope },
    user: context.userId ? { id: context.userId } : undefined,
    extra: context.extra,
  });
}
