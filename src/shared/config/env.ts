import { z } from "zod";

// TODO(template): replace NEXT_PUBLIC_APP_NAME default with your project name,
// and update NEXT_PUBLIC_APP_URL once the production URL is known. Both are
// also referenced from .env.example.
const envSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_APP_NAME: z.string().default("Next Setting"),
  NEXT_PUBLIC_API_URL: z.string().url().default("http://localhost:3000/api"),
  NEXT_PUBLIC_ENABLE_MSW: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  // Sentry browser DSN. Mirror of SENTRY_DSN exposed to the client bundle.
  // Leave unset in dev. CSP `connect-src` is widened automatically when present.
  NEXT_PUBLIC_SENTRY_DSN: z.string().url().optional(),
});

const parsed = envSchema.safeParse({
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_ENABLE_MSW: process.env.NEXT_PUBLIC_ENABLE_MSW,
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
});

if (!parsed.success) {
  // Boot-time validation failure. Cannot use logger — it sits downstream of env in the import graph.
  // eslint-disable-next-line no-console
  console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors);
  throw new Error("Invalid environment variables. See .env.example.");
}

export const env = parsed.data;
