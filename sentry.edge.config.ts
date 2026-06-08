// Sentry init for the Edge runtime (proxy.ts, edge Route Handlers).
//
// Loaded by instrumentation.ts → register() when
// process.env.NEXT_RUNTIME === "edge". The edge runtime is a Web-standards
// JavaScript runtime — node:fs / node:crypto are not available, so this config
// must stay minimal compared to the node config.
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
