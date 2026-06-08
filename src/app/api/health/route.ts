import { NextResponse } from "next/server";

// Route Handler — Next.js 16 App Router pattern.
// Prefer Server Components (read) + Server Actions (write) for your own UI.
// Use Route Handlers only when those don't fit:
//   - public endpoints (health, robots, sitemap, OG via route)
//   - webhooks
//   - third-party API proxies that need server-side credentials
export function GET() {
  return NextResponse.json({ status: "ok" });
}

export const dynamic = "force-static";
