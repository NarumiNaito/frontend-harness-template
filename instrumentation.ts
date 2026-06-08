import * as Sentry from "@sentry/nextjs";

// Next.js instrumentation hook. Called once per server instance before the
// server starts handling requests. We use it to load the runtime-specific
// Sentry config (node vs edge) lazily — importing both would pull edge-only
// code into Node and vice versa.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

// Forwards server-side request errors to Sentry. Without this, errors thrown
// inside RSC / Server Actions / Route Handlers are swallowed by Next and never
// reach Sentry's tracker.
export const onRequestError = Sentry.captureRequestError;
