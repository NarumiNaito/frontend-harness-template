import type { MetadataRoute } from "next";

import { env } from "@/shared/config/env";

// Next 16 file-based sitemap. Reachable at /sitemap.xml.
//
// Static routes are listed inline. For dynamic routes (e.g. /posts/[slug])
// fetch the slugs here and map them — this function runs on the server at
// build / request time depending on the route's caching behavior.
//
// See node_modules/next/dist/docs/01-app/03-api-reference/02-file-conventions/01-metadata/01-sitemap.md
export default function sitemap(): MetadataRoute.Sitemap {
  const base = env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");

  return [
    {
      url: `${base}/`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 1,
    },
  ];
}
