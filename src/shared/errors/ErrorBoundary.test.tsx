import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// `isProd` in ErrorBoundary.tsx is evaluated at module load. To exercise both
// branches we reset the module registry between tests and re-import after
// stubbing NODE_ENV. This is the only reliable way to flip the branch — runtime
// process.env mutation after import has no effect on the captured constant.
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function importBoundary() {
  const mod = await import("./ErrorBoundary");
  return mod.ErrorBoundary;
}

describe("ErrorBoundary — PII leak guards", () => {
  it("does NOT render error.message in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const ErrorBoundary = await importBoundary();
    const error = Object.assign(new Error("DB password=hunter2 leaked"), { digest: "abc123" });

    render(<ErrorBoundary error={error} reset={() => {}} />);

    expect(screen.queryByText(/hunter2/)).toBeNull();
    expect(screen.queryByText(/password/i)).toBeNull();
    expect(screen.queryByText(/DB password=hunter2 leaked/)).toBeNull();
    // Digest is the only safe identifier to surface to end users.
    expect(screen.getByText(/abc123/)).toBeInTheDocument();
  });

  it("does NOT render any message-like text when digest is missing in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const ErrorBoundary = await importBoundary();
    const error = new Error("internal path /var/secret leaked");

    render(<ErrorBoundary error={error} reset={() => {}} />);

    expect(screen.queryByText(/\/var\/secret/)).toBeNull();
    expect(screen.queryByText(/internal path/)).toBeNull();
  });

  it("DOES render error.message in development (for debuggability)", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const ErrorBoundary = await importBoundary();
    const error = new Error("a developer-friendly message");

    render(<ErrorBoundary error={error} reset={() => {}} />);

    expect(screen.getByText(/a developer-friendly message/)).toBeInTheDocument();
  });
});
