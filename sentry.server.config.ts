// Sentry init for the Node.js runtime (RSC, Route Handlers, Server Actions).
//
// This file is loaded by instrumentation.ts → register() when
// process.env.NEXT_RUNTIME === "nodejs".
//
// PII policy:
//   - sendDefaultPii=false stops Sentry from auto-attaching IP / cookies /
//     request headers it has access to.
//   - beforeSend below is a defense in depth that strips fields the SDK might
//     still try to send (cookies, authorization, request body, email).
//   - Pino already redacts these in logs (logger.ts), this mirrors the policy
//     for the secondary sink.
import * as Sentry from "@sentry/nextjs";

import { redactSentryEvent } from "@/shared/observability/sentryRedact";

const dsn = process.env.SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: !!dsn,
  environment: process.env.NODE_ENV,
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,
  sendDefaultPii: false,
  beforeSend(event) {
    return redactSentryEvent(event);
  },
});
