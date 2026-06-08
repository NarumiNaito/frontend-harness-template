"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

import { ErrorBoundary } from "@/shared/errors/ErrorBoundary";

// Root error boundary — required by Sentry to capture errors that escape the
// app/error.tsx boundary (root-layout errors, RSC streaming aborts, etc.).
// Without this file, those errors silently fall to the framework default.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="ja">
      <body>
        <ErrorBoundary error={error} reset={reset} />
      </body>
    </html>
  );
}
