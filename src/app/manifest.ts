import type { MetadataRoute } from "next";

import { env } from "@/shared/config/env";

// Next 16 file-based Web App Manifest. Reachable at /manifest.webmanifest.
// Enables "Add to Home Screen" on mobile and PWA install prompts.
//
// PWA is intentionally minimal in this template — no service worker, no
// offline strategy. Flip `display` to "standalone" / "fullscreen" and wire
// up a service worker (via next-pwa or a hand-rolled register in
// src/app/layout.tsx) when the product needs it.
//
// See node_modules/next/dist/docs/01-app/03-api-reference/02-file-conventions/01-metadata/03-manifest.md
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: env.NEXT_PUBLIC_APP_NAME,
    short_name: env.NEXT_PUBLIC_APP_NAME,
    description: "AI-driven Next.js project bootstrapped with bulletproof-react architecture.",
    start_url: "/",
    display: "browser",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    // TODO(template): replace placeholder favicon with real PWA icons
    // (192x192 + 512x512 + maskable) under /public/icons/ and list them here.
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
    ],
  };
}
