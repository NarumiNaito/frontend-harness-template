# next-setting

**AI 駆動開発に最適化した Next.js 16 テンプレート**。bulletproof-react アーキテクチャをベースに、機械化できる作業 (lint / format / 型チェック / テスト / 生成 / 観測 / セキュリティ / CI) はすべて自動化済み。不要な設定は各自削除して調整して下さい。

---

## TL;DR

```bash
nvm use                                       # Node 22.22.3
corepack enable && corepack prepare pnpm@11.5.1 --activate
pnpm install
pnpm exec playwright install --with-deps      # E2E を使う場合のみ
pnpm exec msw init public/ --save             # MSW を使う場合のみ
cp .env.example .env.local
pnpm dev                                      # http://localhost:3000
```

開発前にすべてのチェックをかけたい場合:

```bash
pnpm run verify          # 完了前検証 (typecheck + lint + format + arch + knip + audit:code + check:auth + test + Storybook)
pnpm run verify:fast     # 反復用 (typecheck + lint + arch + check:auth)
```

---

## 目次

- [スタック](#スタック)
- [ディレクトリ構成](#ディレクトリ構成-bulletproof-react)
- [スクリプト一覧](#スクリプト一覧)
- [機械化されているもの](#機械化されているもの)
- [AI エージェント向け](#ai-エージェント向け)
- [トラブルシューティング](#トラブルシューティング)

---

## スタック

| カテゴリ                 | 技術                                                                                                      |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| フレームワーク           | Next.js 16.2.x (App Router, Turbopack, typedRoutes, `proxy.ts`)                                           |
| UI                       | React 19, Tailwind CSS v4                                                                                 |
| 言語                     | TypeScript 5 (`strict` + `noUncheckedIndexedAccess`)                                                      |
| サーバー状態             | TanStack Query v5                                                                                         |
| クライアント状態         | Zustand                                                                                                   |
| URL 状態                 | nuqs                                                                                                      |
| フォーム/バリデーション  | react-hook-form + Zod                                                                                     |
| API モック               | MSW (Node + Browser)                                                                                      |
| 単体/結合テスト          | Vitest + Testing Library + jsdom (coverage gate 60% global)                                               |
| E2E                      | Playwright (4 shard 並列, blob → merge, smoke タグ抽出)                                                   |
| VRT / a11y               | Playwright `toHaveScreenshot()` + `@axe-core/playwright`                                                  |
| コンポーネント検証       | Storybook 10 + `@storybook/test-runner` + a11y addon                                                      |
| ランタイム品質           | Lighthouse CI (perf / a11y / best-practices / SEO)                                                        |
| Lint                     | ESLint 9 (flat config) + `eslint-config-next` + jsx-a11y + simple-import-sort + unused-imports            |
| 境界 (ESLint)            | `eslint-plugin-boundaries` v6 で bulletproof-react 層を強制                                               |
| 境界 (CI)                | `dependency-cruiser` で belt-and-suspenders                                                               |
| デッドコード             | `knip` (未使用 file/export/dep)                                                                           |
| コード品質監査           | `fallow` (重複 / 複雑度 / 変更コード差分)                                                                 |
| 認可リンタ               | `scripts/check-server-action-auth.mjs` で `requireAuth()` 漏れ検出                                        |
| ファイル命名             | `eslint-plugin-check-file`                                                                                |
| Format                   | Prettier + `prettier-plugin-tailwindcss`                                                                  |
| Git hooks                | Husky (`pre-commit` lint-staged / `commit-msg` commitlint / `pre-push` verify:fast)                       |
| Commit 規約              | Commitlint (Conventional Commits, PR タイトルも CI で検証)                                                |
| Staged ファイル整形      | lint-staged                                                                                               |
| コード生成               | Plop (feature / component / route-segment)                                                                |
| 観測                     | pino (redact 済) + Sentry (`@sentry/nextjs`, PII scrub, global-error 補足)                                |
| セキュリティヘッダ       | per-request CSP (nonce) + HSTS + X-Frame + Permissions-Policy                                             |
| 認証                     | generic JWT-cookie (`jose`) — Auth0 / Clerk / Cognito / Firebase / Supabase 等に env 3 つで載せ替え可     |
| CSRF / Rate Limit / SSRF | `src/proxy.ts` + `@upstash/ratelimit` + DNS rebinding 防御付き fetch guard                                |
| CI                       | GitHub Actions (validate / security / build + size-limit / e2e × 4 shard / storybook)                     |
| サプライチェーン         | Dependabot (SHA pin) / gitleaks / CodeQL / OSSF Scorecard / `dependency-review-action` / SBOM (CycloneDX) |
| バンドル予算             | `size-limit` (CI で gate)                                                                                 |
| AI ループ                | `.claude/settings.json` で PreToolUse 安全フック + PostToolUse (auto-fix) + Stop (verify) hook            |
| Test Agents              | Playwright `init-agents` (planner / generator / healer) + `playwright-test` MCP server                    |

---

## ディレクトリ構成 (bulletproof-react)

```
.
├── src/
│   ├── app/                       Next.js App Router (ルーティング専用)
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   ├── loading.tsx
│   │   ├── error.tsx
│   │   ├── global-error.tsx       Sentry 補足ロート
│   │   ├── not-found.tsx
│   │   ├── globals.css
│   │   ├── manifest.ts / robots.ts / sitemap.ts
│   │   └── api/                   Route Handler
│   ├── features/<feature>/        機能単位モジュール (Plop で生成)
│   │   ├── api/
│   │   ├── actions/               Server Actions (requireAuth + zod 雛形)
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── stores/
│   │   ├── types/
│   │   ├── utils/
│   │   └── index.ts               外部公開境界
│   ├── shared/                    全体共有
│   │   ├── auth/                  requireAuth / requireRole / jwtCookie
│   │   ├── components/ui/         汎用プリミティブ + .stories.tsx
│   │   ├── config/                env (Zod 検証) / serverEnv / paths
│   │   ├── errors/                AppError / ErrorBoundary
│   │   ├── hooks/
│   │   ├── lib/                   apiClient (apiFetch) / logger (pino) / reactQuery
│   │   ├── observability/         errorReporter / sentryRedact
│   │   ├── providers/             Providers (TanStack Query / Nuqs)
│   │   ├── security/              csp / csrf / fetchGuard / rateLimit
│   │   ├── stores/                Zustand
│   │   ├── types/
│   │   └── utils/                 cn (clsx + tailwind-merge) ほか
│   ├── testing/                   setup.ts / test-utils.tsx / MSW handlers
│   └── proxy.ts                   Next 16 proxy (CSP / CSRF / Rate Limit / req-id)
├── tests/                          Playwright (smoke / a11y / VRT / security headers)
├── specs/                          Test Agents が出力するテスト計画 Markdown
├── plop-templates/                 Plop 雛形
├── public/
├── docs/                           runbook / template-checklist
├── scripts/                        check:auth など補助スクリプト
├── instrumentation.ts              Sentry server register hook
├── instrumentation-client.ts       Sentry client init
├── sentry.server.config.ts
├── sentry.edge.config.ts
├── .husky/                         Git hooks
├── .github/
│   ├── workflows/                  ci / codeql / lighthouse / scorecard / vrt-baselines /
│   │                                dependency-review / pr-title / sbom / auto-merge
│   ├── ISSUE_TEMPLATE/
│   ├── PULL_REQUEST_TEMPLATE.md
│   ├── CODEOWNERS
│   ├── SECURITY.md
│   ├── copilot-instructions.md     (AGENTS.md を参照)
│   └── dependabot.yml
├── .storybook/                     main.ts / preview.ts / test-runner.ts
├── .vscode/                        推奨設定 + 推奨拡張
├── .devcontainer/                  Codespaces / Dev Container 設定
├── .claude/                        Claude Code hooks + agents + prompts
├── .fallow-baselines/              Fallow audit baseline (コミット対象)
├── AGENTS.md                       AI エージェント向けルール (権威ドキュメント)
├── CLAUDE.md                       AGENTS.md を import
├── CONTRIBUTING.md                 contribution guide
└── (config: next.config.ts / tsconfig.json / eslint.config.mjs /
            .prettierrc.json / vitest.config.ts / playwright.config.ts /
            plopfile.mjs / commitlint.config.mjs / .editorconfig /
            .gitattributes / .lighthouserc.json / .size-limit.json /
            .fallowrc.json / .nvmrc / .npmrc / .env.example /
            .dependency-cruiser.cjs / knip.json /
            .mcp.json / pnpm-workspace.yaml)
```

### 依存方向ルール

```
app  →  features  →  shared
```

- **features 間の直接 import 禁止**。共通化したくなったら `shared/` に上げる（2 feature で実利用されてから）
- features の外には **`@/features/<name>` のバレル経由のみ** で公開（深い import は ESLint error）
- 環境変数: クライアント = `@/shared/config/env`、サーバー秘匿 = `@/shared/config/serverEnv`（`process.env` 直読み禁止）
- features・shared から素の `fetch()` 禁止 → `@/shared/lib/apiClient` の `apiFetch()`（RSC のみ例外）

---

## スクリプト一覧

| script                      | 動作                                                                                                                       |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                  | Next.js dev server (Turbopack)                                                                                             |
| `pnpm build`                | プロダクションビルド                                                                                                       |
| `pnpm run analyze`          | bundle analyzer 付きビルド                                                                                                 |
| `pnpm start`                | ビルド成果物の起動                                                                                                         |
| `pnpm run lint`             | ESLint                                                                                                                     |
| `pnpm run lint:fix`         | ESLint + autofix                                                                                                           |
| `pnpm run format`           | Prettier 書き込み                                                                                                          |
| `pnpm run format:check`     | Prettier 差分検出                                                                                                          |
| `pnpm run typecheck`        | `tsc --noEmit`                                                                                                             |
| `pnpm test`                 | Vitest watch                                                                                                               |
| `pnpm run test:run`         | Vitest 1回実行                                                                                                             |
| `pnpm run test:coverage`    | Vitest + coverage (global 60% gate)                                                                                        |
| `pnpm run test:e2e`         | Playwright                                                                                                                 |
| `pnpm run test:e2e:ui`      | Playwright UI mode                                                                                                         |
| `pnpm run test:e2e:install` | Playwright ブラウザ取得                                                                                                    |
| `pnpm run smoke`            | Playwright `@smoke` タグだけ抽出                                                                                           |
| `pnpm run storybook`        | Storybook dev (`localhost:6006`)                                                                                           |
| `pnpm run build-storybook`  | Storybook 静的ビルド                                                                                                       |
| `pnpm run test-storybook`   | `storybook-static` を serve して `@storybook/test-runner` (a11y / play) 実行                                               |
| `pnpm run arch`             | dependency-cruiser で境界違反を検出                                                                                        |
| `pnpm run arch:graph`       | 依存グラフ SVG を生成 (要 graphviz)                                                                                        |
| `pnpm run knip`             | 未使用 file/export/dep の検出                                                                                              |
| `pnpm run knip:fix`         | knip で安全な範囲を自動修正                                                                                                |
| `pnpm run audit:code`       | Fallow による重複 / 複雑度 / 変更コード差分監査                                                                            |
| `pnpm run audit:code:ci`    | 同上 JSON 出力                                                                                                             |
| `pnpm run check:auth`       | Server Action / Route Handler の `requireAuth()` 漏れ検出                                                                  |
| **`pnpm run verify`**       | **完了前検証** (typecheck + lint + format:check + arch + knip + audit:code + check:auth + test:run + Storybook build/test) |
| `pnpm run verify:fast`      | 反復検証 (typecheck + lint + arch + check:auth)                                                                            |
| `pnpm run size`             | `size-limit` でバンドル予算チェック                                                                                        |
| `pnpm run size:why`         | size-limit 詳細 (なぜ大きいか)                                                                                             |
| `pnpm generate`             | Plop (feature / component / route-segment の雛形生成)                                                                      |
| `pnpm run msw:init`         | MSW Service Worker を `public/` に配置                                                                                     |

---

## 機械化されているもの

### 四重ゲート

```
保存時 (VSCode)   →  pre-commit       →  pre-push       →  CI
ESLint + Prettier    lint-staged         verify:fast       verify 相当 + e2e + storybook + lighthouse + 各 security
```

### ローカル

- **保存時** : VSCode で ESLint 自動修正 + Prettier フォーマット
- **pre-commit** : `lint-staged` が変更ファイルに ESLint --fix と Prettier を適用
- **commit-msg** : Commitlint で Conventional Commits を強制
- **pre-push** : `pnpm run verify:fast` (typecheck + lint + arch + check:auth) で push を堰き止める
- **コード生成** : `pnpm generate` で feature / component / route-segment の雛形を生成
- **AI ループ** : `.claude/settings.json` の `PreToolUse` で破壊的コマンドをブロック、`PostToolUse` で編集ファイルを Prettier + ESLint --fix、`Stop` で `pnpm run verify` を回し失敗時は exit 2 でエージェントに継続を強制

### CI (GitHub Actions on push/PR to `main`)

- **`validate`** : format:check → lint → typecheck → arch → knip → audit:code → check:auth → test:run (coverage 付き) → PR コミット commitlint
- **`security`** : `pnpm audit --prod --audit-level=high` + Gitleaks
- **`build`** : `next build` + `size-limit` でバンドル予算ゲート
- **`e2e`** (4 shard 並列) + **`e2e-report`** : Playwright を `next start` に当てて CSP / HSTS / VRT / security headers / a11y / smoke を検証、blob レポートを 1 つに merge
- **`storybook`** : Storybook build + `test-storybook` (a11y / play / render)
- **`codeql`** : SAST (security-extended クエリ)
- **`lighthouse`** : ランタイム perf / a11y / best-practices / SEO (`.lighthouserc.json` 閾値で gate)
- **`scorecard`** : OSSF Scorecard SARIF アップロード
- **`dependency-review`** : PR で追加された依存の脆弱性 / ライセンス gate
- **`pr-title`** : Conventional Commits 形式の PR タイトル検証 (squash merge 用)
- **`sbom`** : CycloneDX SBOM 生成 + artifact upload
- **`vrt-baselines`** : 手動 dispatch で Linux ベースラインを再生成
- **`actionlint`** : `.github/workflows/**` の YAML / shell を lint (workflow 改変 PR で発火)
- **`dependabot-auto-merge`** : patch + minor の Dependabot PR を CI green 時に自動マージ
- **`release-please`** : main マージで Conventional Commits から Release PR を自動生成 / 更新
- **Dependabot** : 週次で依存更新 PR (next / testing / linting / storybook 等でグルーピング、Actions は SHA pin)

### Repository 設定 (IaC)

Branch protection / squash merge 強制 / secret scanning などのリポジトリ側設定は `.github/settings.yml` に宣言済み。反映するには [Probot/settings](https://github.com/apps/settings) GitHub App をリポジトリに install:

1. https://github.com/apps/settings を install
2. main にマージされた `.github/settings.yml` が自動で適用される
3. 以降は PR レビュー経由で設定変更 (Web UI からの黙々改変を排除)

`required_status_checks.contexts` は workflow の job `name:` と完全一致が必要。job 名を変えるときは同じ PR で settings.yml も更新する。

### 境界とデッドコードの守り方

- **ESLint (`eslint-plugin-boundaries` v6)** : 開発中即座に境界違反を検出。`app → features → shared` の依存方向と feature 間 import 禁止を強制
- **`dependency-cruiser`** : CI の belt-and-suspenders。`pnpm run arch:graph` で依存グラフを SVG 化可能 (要 graphviz)
- **`knip`** : 未使用 file / export / dep を検出。プルリク時に Dead code を増やさない
- **`fallow`** : 重複コード / 複雑度ホットスポット / 変更コード差分監査 (knip / depcruise が拾わない領域専用)

`AGENTS.md §2.5` に「なぜ重複しているように見えるツールを残しているか」を集約。

### Conventional Commits 早見表

```
feat:     新機能
fix:      バグ修正
docs:     ドキュメント
style:    フォーマット (動作不変)
refactor: リファクタ
perf:     パフォーマンス改善
test:     テスト追加・修正
build:    ビルド/依存
ci:       CI 設定
chore:    雑務
revert:   revert コミット
```

---

## AI エージェント向け

このリポジトリは Claude Code / Codex / Cursor / Copilot 等で快適に動くよう設計してある。

- **`AGENTS.md`** : 全エージェント共通の行動ルール (依存方向 / Next.js 16 の差分 / 機械化済みタスク / セキュリティ禁則)。**権威ドキュメント**
- **`CLAUDE.md`** : Claude Code 用エントリ。中身は `AGENTS.md` を import
- **`.github/copilot-instructions.md`** : GitHub Copilot 用エントリ。`AGENTS.md` を参照
- **`.claude/settings.json`** : Claude Code 専用の hooks
  - `PreToolUse` : `rm -rf` / `git push --force` / `.env*` 書き込み等の破壊的操作をブロック
  - `PostToolUse` : `Write/Edit/MultiEdit` 後に対象ファイルへ Prettier + `eslint --fix`。残ったエラーは stderr で Claude にフィードバックされ自動修正される
  - `Stop` : 応答終了時に `pnpm run verify` を実行。失敗時 exit 2 で作業継続を強制 (`CLAUDE_STOP_HOOK_ACTIVE` で無限ループ防止)
- **`.claude/agents/` + `.claude/prompts/`** : Playwright Test Agents (planner / generator / healer)。`pnpm` 越しに `playwright run-test-mcp-server` を起動 (`.mcp.json`) してブラウザを直接操作
- **ローカルドキュメント** : Next.js の API は学習データと差があるため、`node_modules/next/dist/docs/` を必ず参照
- **生成は Plop** : 手書きせず `pnpm generate`
- **完了前** : `pnpm run verify` を走らせる (機械化済みなので AI も人間も同じコマンド)

### 機械化したもの / できないもの

ESLint で error / warn に落とせるものは機械化済み:

| ルール                                | 仕組み                                                    |
| ------------------------------------- | --------------------------------------------------------- |
| 層を跨ぐ import の禁止                | `boundaries/dependencies`                                 |
| feature 間 import の禁止              | `boundaries/dependencies` (capture: feature)              |
| features の深い import 禁止           | `no-restricted-imports` (`@/features/<name>` バレルのみ)  |
| TanStack Query 永続化禁止             | `no-restricted-imports` (persist-client 系を error)       |
| ファイル命名 (kebab / Pascal)         | `check-file/filename-naming-convention`                   |
| import 並び替え                       | `simple-import-sort`                                      |
| 未使用 import / var                   | `unused-imports`                                          |
| `console.*` 直書き                    | `no-console` (logger のみ exempt)                         |
| 素の `fetch()` 禁止 (features/shared) | `no-restricted-globals` (`@/shared/lib/apiClient` を使う) |
| axios 禁止                            | `no-restricted-imports`                                   |
| 未 await な Promise                   | `@typescript-eslint/no-floating-promises`                 |
| イベントハンドラ以外の void return    | `@typescript-eslint/no-misused-promises`                  |
| `requireAuth()` 漏れ                  | `scripts/check-server-action-auth.mjs` (専用 linter)      |
| 重複コード / 複雑度                   | Fallow audit                                              |
| バンドル予算                          | `size-limit`                                              |
| ランタイム perf / a11y                | Lighthouse CI                                             |
| 静的脆弱性 (自コード)                 | CodeQL                                                    |
| 依存脆弱性                            | `pnpm audit` + Dependabot + `dependency-review-action`    |
| Secret コミット                       | Gitleaks                                                  |

機械化できないもの (= AGENTS.md に方針として残す):

- 早期リターン / ガード節でネストを浅く
- JSX 内に複雑なロジックを書かない
- 条件分岐をオブジェクト対応表に
- コメントは "why" を書く
- `shared/` への昇格は 2 feature で実利用されてから

---

## トラブルシューティング

### `pnpm install` が失敗する

`engine-strict=true` を設定済み。Node 22 系 / pnpm 11 系を `.nvmrc` の指示通り使う:

```bash
nvm use
corepack enable && corepack prepare pnpm@11.5.1 --activate
```

### Husky フックが動かない

```bash
pnpm install         # prepare スクリプトで husky が初期化される
chmod +x .husky/*    # 念のため
```

### MSW の Service Worker が無い

```bash
pnpm exec msw init public/ --save
```

### Playwright のブラウザが無い

```bash
pnpm exec playwright install --with-deps
```

### ESLint flat config が VSCode で動かない

`.vscode/settings.json` で `eslint.useFlatConfig: true` を設定済み。
ESLint 拡張のバージョンが古い場合は更新する。

### VRT (Playwright `toHaveScreenshot()`) が macOS で落ちる

baseline は **CI と同じ Linux** で生成するのが原則。`.github/workflows/vrt-baselines.yml` を手動 dispatch して artifact をダウンロード → `tests/visual/*-snapshots/` にコミット。

### 本番 `next build` が `UPSTASH_REDIS_REST_URL` / `AUTH_JWT_*` 未設定で落ちる

意図的なフェイルセーフ。`next.config.ts` の build guard が、in-memory rate-limit や未配線 auth で本番に出るのを防いでいる。CI / dev で意図的に skip したい場合のみ `ALLOW_INMEMORY_RATELIMIT=true` をセット。

---

## ライセンス

Private (このリポジトリのテンプレート用途)。
