import Link from "next/link";

const features = [
  { label: "App Router", value: "src/app" },
  { label: "Architecture", value: "bulletproof-react" },
  { label: "Test", value: "Vitest + Playwright" },
  { label: "Data", value: "TanStack Query + Zustand" },
  { label: "Form", value: "react-hook-form + Zod" },
  { label: "Mocking", value: "MSW" },
  { label: "Lint/Format", value: "ESLint + Prettier" },
  { label: "Hooks", value: "Husky + lint-staged + commitlint" },
  { label: "Generate", value: "Plop" },
  { label: "CI", value: "GitHub Actions" },
];

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 py-20">
      <header className="flex flex-col gap-2">
        <p className="text-sm font-medium text-neutral-500">next-setting</p>
        <h1 className="text-3xl font-semibold tracking-tight">AI-driven Next.js starter</h1>
        <p className="text-sm text-neutral-600">
          Next.js 16 + bulletproof-react architecture. Edit{" "}
          <code className="rounded bg-neutral-100 px-1 py-0.5 font-mono text-xs">
            src/app/page.tsx
          </code>{" "}
          to get started.
        </p>
      </header>

      <section>
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-neutral-500 uppercase">
          Stack
        </h2>
        <dl className="grid grid-cols-1 gap-y-2 text-sm sm:grid-cols-2 sm:gap-x-6">
          {features.map((f) => (
            <div key={f.label} className="flex justify-between border-b border-neutral-200 py-2">
              <dt className="text-neutral-500">{f.label}</dt>
              <dd className="font-mono text-neutral-900">{f.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold tracking-wide text-neutral-500 uppercase">Next</h2>
        <ul className="list-inside list-disc text-sm text-neutral-700">
          <li>
            <code className="font-mono">pnpm generate</code> で feature / component を生成
          </li>
          <li>
            <code className="font-mono">pnpm run verify</code> で typecheck / lint / format / arch /
            knip / audit / auth-check / test / Storybook を一括実行
          </li>
          <li>
            <Link href="/" className="underline">
              README.md
            </Link>{" "}
            に詳細
          </li>
        </ul>
      </section>
    </main>
  );
}
