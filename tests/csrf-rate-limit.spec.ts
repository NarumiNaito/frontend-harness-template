import { expect, test } from "@playwright/test";

// Locks in the CSRF + rate-limit behaviour enforced by src/proxy.ts.
// AI rewrites of proxy.ts (or matcher narrowing that re-excludes /api) would
// silently disable these defenses — these tests fail loudly if that regresses.
//
// We POST to /api/health because:
//   - it exists in the matched path tree (proxy runs before the route handler)
//   - the route only exports GET, so a CSRF-allowed POST falls through to 405
//   - that lets us tell "proxy passed" (405) apart from "proxy blocked" (403/429)

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

test.describe("CSRF — proxy.ts mutation gate @smoke", () => {
  test("POST without Origin/Referer is rejected with 403", async ({ request }) => {
    // Playwright sets neither Origin nor Referer on raw fetch unless asked.
    const response = await request.fetch("/api/health", { method: "POST" });
    expect(response.status()).toBe(403);
    expect(await response.text()).toMatch(/missing-origin|bad-origin/);
  });

  test("POST with mismatched Origin is rejected with 403", async ({ request }) => {
    const response = await request.fetch("/api/health", {
      method: "POST",
      headers: { Origin: "https://attacker.example.com" },
    });
    expect(response.status()).toBe(403);
    expect(await response.text()).toMatch(/bad-origin/);
  });

  test("POST with allowed Origin passes CSRF (falls through to 405)", async ({ request }) => {
    const response = await request.fetch("/api/health", {
      method: "POST",
      headers: { Origin: APP_URL },
    });
    // The handler only exports GET, so a CSRF-allowed POST yields 405.
    // Anything < 400 would mean the handler answered; 403 would mean CSRF blocked.
    expect([405, 200, 204]).toContain(response.status());
  });
});

test.describe("Rate limit — proxy.ts mutation budget @smoke", () => {
  // MUTATION_LIMIT = 20 req / 10s in proxy.ts. Send 25 to be safely past it.
  // In-memory buckets are per-process; CI runs against `next start` (single
  // process) so the counter is shared across this test's requests.
  test("burst of mutations from the same client trips 429", async ({ request }) => {
    const headers = { Origin: APP_URL };
    const statuses: number[] = [];

    for (let i = 0; i < 25; i++) {
      const response = await request.fetch("/api/health", { method: "POST", headers });
      statuses.push(response.status());
    }

    const blocked = statuses.filter((s) => s === 429);
    expect(
      blocked.length,
      `expected ≥1 of 25 requests to hit 429, got statuses=${statuses.join(",")}`,
    ).toBeGreaterThan(0);
  });
});
