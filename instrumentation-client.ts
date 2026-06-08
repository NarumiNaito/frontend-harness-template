// Sentry init for the browser. Next.js loads this file once on the client side
// during hydration. The file name `instrumentation-client.ts` is the Next 15+
// convention (older docs may show `sentry.client.config.ts`).
import * as Sentry from "@sentry/nextjs";

import { redactSentryEvent } from "@/shared/observability/sentryRedact";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: !!dsn,
  environment: process.env.NODE_ENV,
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,
  // No session replay — it captures DOM mutations and can leak PII even with
  // masking. Re-enable explicitly once your team has reviewed the policy.
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 0,
  sendDefaultPii: false,
  beforeSend(event) {
    return redactSentryEvent(event);
  },
});

// Required by @sentry/nextjs for client-side router navigation tracing.
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
