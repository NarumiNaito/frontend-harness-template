import type { MetadataRoute } from "next";

import { env } from "@/shared/config/env";

// Next 16 file-based robots.txt. Reachable at /robots.txt.
//
// Defaults: allow indexing of everything except API and Sentry tunnel.
// Restrict further per-environment (e.g. block all on staging) by gating
// on env.NEXT_PUBLIC_APP_URL or a dedicated NEXT_PUBLIC_ROBOTS_POLICY var.
//
// See node_modules/next/dist/docs/01-app/03-api-reference/02-file-conventions/01-metadata/02-robots.md
export default function robots(): MetadataRoute.Robots {
  const base = env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // /api: server endpoints aren't pages — no value to index, and bots
        //       crawling them generates noise + wastes rate-limit budget.
        // /monitoring: Sentry client-event tunnel (see next.config.ts).
        disallow: ["/api/", "/monitoring"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
