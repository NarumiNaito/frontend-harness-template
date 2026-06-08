"use client";

import { useEffect } from "react";

import { captureError } from "@/shared/observability/errorReporter";

type ErrorBoundaryProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

const isProd = process.env.NODE_ENV === "production";

export function ErrorBoundary({ error, reset }: ErrorBoundaryProps) {
  useEffect(() => {
    captureError(error, { scope: "ErrorBoundary", extra: { digest: error.digest } });
  }, [error]);

  // In production, never render `error.message`: server-side errors can include
  // internal paths, query fragments, or upstream payloads. The `digest` is a
  // short opaque id callers can quote to support — safe to surface.
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <h2 className="text-2xl font-semibold">Something went wrong</h2>
      {isProd ? (
        error.digest ? (
          <p className="text-sm text-neutral-500">Reference: {error.digest}</p>
        ) : null
      ) : (
        <p className="text-sm text-neutral-500">{error.message}</p>
      )}
      <button
        type="button"
        onClick={reset}
        className="rounded-md border border-neutral-300 px-4 py-2 text-sm hover:bg-neutral-100"
      >
        Try again
      </button>
    </div>
  );
}
