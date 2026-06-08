import Link from "next/link";

import { paths } from "@/shared/config/paths";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <h2 className="text-2xl font-semibold">Not Found</h2>
      <p className="text-sm text-neutral-500">The page you are looking for does not exist.</p>
      <Link
        href={paths.home.getHref()}
        className="rounded-md border border-neutral-300 px-4 py-2 text-sm hover:bg-neutral-100"
      >
        Back to home
      </Link>
    </div>
  );
}
