<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

<!-- END:nextjs-agent-rules -->

# Agents Guide

> 機械強制（lint / 型 / depcruise / knip / CI）で落ちるルールはここに書かない。
> このドキュメントは「機械が落とせない判断系」と「事故ったら致命的な禁則」だけに絞る。

---

## 0. 黄金ループ

```
変更 → 反復は `pnpm run verify:fast` → 完了報告の前に `pnpm run verify` を 1 回 → 緑なら報告
```

- Claude Code の **Stop hook は `verify:fast`**（typecheck + lint + arch + check:auth、~15-30s）で軽く回す
- **完了報告の前に明示的に `pnpm run verify` を 1 回** 回す（full: format + knip + audit:code + check:licenses + test + Storybook ビルド + test-storybook ≈ 2-5 分）。CI / pre-push でも回るが、PR を出す前にローカルで通っていることが報告の前提
- 「たぶん通る」で報告しない。test / lint を**無効化して通すのは禁止**

---

## 1. Next.js 16.2 / React 19 の差分（学習データと違う点）

- App Router 専用 (`src/app/**`)。Pages Router 不使用
- `middleware.ts` → **`proxy.ts`**（`src/proxy.ts`）
- バンドラ: **Turbopack** デフォルト
- `typedRoutes` 有効 → 型付きルートは `src/shared/config/paths.ts` の `paths.x.getHref()`
- Tailwind **v4** (`@tailwindcss/postcss`)

実装前に該当ドキュメントを `node_modules/next/dist/docs/` で `Read` 確認。

### proxy.ts は Edge ランタイム

`src/proxy.ts` と、そこから（直接 / 間接）import される全モジュールは **Edge ランタイムで動く**。学習データの「middleware は Node 互換」感覚で書くと事故るので注意:

- **使えない**: `fs` / `child_process` / `net` / `dgram` / `tls` / Node 専用の `crypto` API（`crypto.randomBytes` 等）。`bcrypt` のような native binding 系の npm パッケージも全滅
- **使える**: Web 標準の `crypto.subtle` / `fetch` / `Request` / `Response` / `Headers` / `URL` / `TextEncoder`、`jose`（JWKS 込み、Edge 対応）、`@upstash/redis`（HTTP ベースなので Edge OK）
- **dns.lookup は server-side のみ**: `src/shared/security/fetchGuard.ts` の DNS rebinding チェックは Node 専用 `dns` を使うので、Server Component / Server Action / Route Handler から `apiFetch()` を呼んだときだけ発火する。proxy.ts 内で外部 fetch する設計にしない
- **同期 IO 禁止**: Edge は cold start が高頻度なので `await` を挟まない長い処理を書かない（CPU 専有時間に上限がある）

---

## 2. アーキテクチャ（bulletproof-react）

```
src/app       ルーティング専用 (page / layout / route)
src/features  機能モジュール (api / actions / components / hooks / stores / types / utils)
src/shared    全体共有 (ui / lib / config / auth / security / observability ...)
src/testing   test-utils / MSW
tests/          Playwright
```

依存方向: **`app → features → shared` のみ**。逆向き・横断・features 間 import は CI で落ちる。

- features の外部公開は `@/features/<name>` 経由のみ（深い import は ESLint error）
- 環境変数: クライアント = `@/shared/config/env`、サーバー秘匿 = `@/shared/config/serverEnv`（`process.env` 直読み禁止）
- `shared/` への昇格は **2 feature で実利用されてから**（予測で先回りしない）

### 新規ファイルは雛形から

```bash
pnpm generate     # feature / component / route-segment
```

手書きで雛形を作らない。命名・構造が揺れる原因。

---

## 2.5 静的解析レイヤー — 何を何で見るか

| ツール                      | 役割                                                   | 重複しているように見えるが残す理由                                                                                                    |
| --------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| **ESLint + boundaries**     | IDE リアルタイムの import 違反検出 / コード品質        | AI が編集中に即フィードバックされる「最初の壁」。CI 専用ツールでは代替不可                                                            |
| **dependency-cruiser**      | アーキ違反 / 循環依存（`arch:graph` で SVG 出力可）    | `eslint-plugin-boundaries` より rule DSL が表現力高い（`from`/`to` を正規表現で書ける）。SVG 生成も他で代替不可                       |
| **Knip**                    | unused file / export / dependency                      | Next 16 App Router / Storybook 10 / Vitest 4 の edge case を拾う plugin が成熟。Fallow が同等に枯れるまで（6–12ヶ月）は併用           |
| **Fallow**                  | 重複コード / 複雑度ホットスポット / 変更コード差分監査 | **Knip / depcruise でカバーされない領域専用**。AI が「似たロジックを別ファイルで再実装する」事故 / 関数肥大化を機械検出する唯一の手段 |
| **check:auth (`scripts/`)** | `requireAuth()` 漏れの専用 linter                      | ESLint で書くと依存解析が重くなる。専用スクリプトで CI / pre-push 両方から呼ぶ                                                        |

**Fallow と Knip が重複しているように見えるが消さない**: Knip は Next 16 plugin 経由で `src/app/**` の暗黙的 entry point を正しく解釈するが、Fallow は若い（npm v1 系）ので Next 16 特有の edge case を見逃すリスクがある。両方走らせて「Knip が拾った unused を Fallow が見逃したら Knip を信じる」が現状の運用。

Fallow の duplication / complexity 警告を `// fallow-ignore` で握りつぶさない（理由なき suppression は CI で stale 検知される）。

---

## 3. UI / a11y

- `src/shared/components/ui/**` と `src/features/*/components/**` は `.stories.{ts,tsx}` を併設
- a11y は `jsx-a11y/recommended` + Storybook a11y addon で検出 → 違反は `eslint-disable` せず直す
- preview は `src/app/globals.css` を読むので Tailwind v4 がそのまま使える

---

## 4. パフォーマンス / バンドル

バンドル予算は **`.size-limit.json` で CI 強制**。超えたら build 落ちる。
予算を上げる PR は本文で理由を明示（依存追加 / 機能追加）。**回避目的の引き上げは禁止**。

---

## 5. Server / Client コンポーネント

- デフォルト Server Component。`"use client"` は **末端の葉** にだけ
- 関数 prop が必要 = Client

---

## 6. データフェッチ

| 用途                | 手段                                                         |
| ------------------- | ------------------------------------------------------------ |
| 読み取り            | Server Component で `fetch`（`cache` / `revalidate` を明示） |
| 書き込み / 副作用   | **Server Actions** を優先                                    |
| クライアント再取得  | TanStack Query                                               |
| 外部 API への proxy | Route Handler (`src/app/api/`)                               |

features・shared での素の `fetch()` 禁止 → `@/shared/lib/apiClient` の `apiFetch()` を使う（RSC `src/app/**` のみ例外）。

### Server Action の最小形（**この順番を崩さない**。`pnpm generate feature` の雛形が強制）

```ts
"use server";
import { z } from "zod";
import { requireAuth } from "@/shared/auth/requireAuth";
import { AppError } from "@/shared/errors/AppError";
import { captureError } from "@/shared/observability/errorReporter";

const inputSchema = z.object({ name: z.string().min(1).max(200) });

export async function createX(formData: FormData) {
  const user = await requireAuth(); // ① 認可
  const parsed = inputSchema.safeParse({ name: formData.get("name") });
  if (!parsed.success) throw new AppError("invalid input"); // ② 入力検証
  try {
    // ③ ドメイン処理
  } catch (cause) {
    captureError(cause, { scope: "createX", userId: user.id }); // ④ 観測
    throw new AppError("x-unavailable", { cause });
  }
  // ⑤ revalidatePath(...) または redirect(...)
}
```

`parsed.data` を経由せず `formData.get(...)` を直接 DB / API に渡さない。

### Route Handler (`src/app/api/**/route.ts`)

mutation メソッド（POST/PUT/PATCH/DELETE）は **必ず冒頭で `await requireAuth()`**。
公開 endpoint にしたい場合は PR 本文で理由を明示する。

---

## 6.5 i18n（未採用）

このテンプレは **i18n を意図的に入れていない**。多言語化が要件になった時点で:

- **採用候補**: `next-intl`（App Router ネイティブ対応 / Server Component 互換）。`next-i18next` は Pages Router 前提なので Next 16 では使わない
- **入れる前の判断**: 「英語と日本語の 2 言語」程度なら `src/shared/i18n/messages/{ja,en}.ts` を手書き + Server Component 内で `headers().get("accept-language")` 判定でも足りる。next-intl はバンドルが乗るのでまず本当に必要か検証
- **入れる時の場所**: `src/shared/i18n/`。features 内に翻訳ファイルを持たない（言語切替時の漏れ防止）
- **AI が勝手に入れない**: 「翻訳の必要性」を会話で確認してから依存追加。User-facing 文字列を後から差し替えるのは安いが、`useTranslations()` を全コンポーネントに撒くと撤回コストが跳ね上がる

---

## 6.6 データ層 / DB（未採用）

このテンプレは **ORM / DB クライアントを入れていない**。理由は「アプリの形が決まる前に ORM を選ぶと、選定基準が `今 import が通ること` になってしまう」から。実際にデータを扱うフェーズで以下を判断:

- **採用候補**:
  - **Drizzle** — TypeScript ファースト、Edge 互換、マイグレーションが SQL に近い。Postgres / MySQL / SQLite / Neon / PlanetScale / D1 全対応。**第一選択**
  - **Prisma** — 成熟度 No.1。スキーマ DSL が綺麗。ただし Edge 互換は Driver Adapter 経由で制約あり。学習コスト低い
  - **Kysely** — SQL に近く、型推論が強力。Drizzle の代替候補だが migration ツールチェーンは別立て
- **入れる時の場所**: `src/shared/db/`（client / schema / migrations）。**features 内に直接 client を作らない**（接続プール暴発の原因）
- **server-only**: DB client モジュールには必ず `import "server-only";` を 1 行目に書く（client bundle 混入を build エラーで止める）
- **migration の自動実行禁止**: `next start` / `next build` で migration を走らせない。デプロイパイプラインで明示的に `drizzle-kit migrate` / `prisma migrate deploy` を 1 ステップとして分離
- **接続文字列の env 名**: `DATABASE_URL`（`.env.example` に placeholder 済み）。読み取り専用 replica があれば `DATABASE_REPLICA_URL`
- **PII カラム**: pino redact (`src/shared/lib/logger.ts`) と Sentry redact (`src/shared/observability/sentryRedact.ts`) のフィールド名一覧を、追加 PR で必ず同期更新

---

## 7. TanStack Query — 事故ポイント

キャッシュ起因のインシデント（個人情報漏洩・古い UI）は AI が一番起こす。**全部の規約をここに集約**。

### RSC で prefetch するときは per-request QueryClient

`src/shared/lib/reactQuery.ts` の `makeQueryClient()` を server で **singleton 化しない**。
prefetch を追加する場合は `React.cache(() => makeQueryClient())` で per-request にラップする。
client 側 `Providers.tsx:14` の `useState(() => makeQueryClient())` は触らない（per-tab で正しい）。

### query key にユーザースコープを含める

```ts
useQuery({ queryKey: ["profile"], ... })           // NG: 別ユーザーで cache hit して他人のデータが見える
useQuery({ queryKey: ["profile", userId], ... })   // OK
```

ユーザー依存データは **必ず userId（または相当の識別子）を key に含める**。

### ログアウト時に `queryClient.clear()`

同じブラウザで別ユーザーがログインしたとき、前ユーザーの cache が残ると個人情報漏洩。
ログアウト導線の最後で `queryClient.clear()` を呼ぶ。

### Mutation 後の invalidate を忘れない

Server Action で書き込み後、client 側 query を invalidate しないと UI が古いまま。

```ts
const mutation = useMutation({
  mutationFn: createX,
  onSuccess: () => queryClient.invalidateQueries({ queryKey: ["x"] }),
});
```

RSC 側は `revalidatePath` / `revalidateTag` をセットで呼ぶ。

### localStorage / sessionStorage への永続化は禁止

`persistQueryClient` + `@tanstack/query-async-storage-persister` を依存に**追加しない**。
PII がディスクに残り XSS で抜かれる。必要なら別途レビュー。

---

## 8. 状態管理

| 状態                        | 手段                                              |
| --------------------------- | ------------------------------------------------- |
| URL / 検索パラメータ        | **nuqs**（`useState` + `router.push` 手書き禁止） |
| サーバーデータ              | TanStack Query                                    |
| クライアントローカル        | `useState` / `useReducer`                         |
| グローバル UI（モーダル等） | Zustand（`src/shared/stores/`）                   |

`NuqsAdapter` は `src/shared/providers/Providers.tsx` で root に挿入済み → コンポーネント側で `useQueryState(...)` をそのまま import して使える。

---

## 9. テスト

- 単体: 対象と同階層に `Foo.test.tsx` / `useFoo.test.ts`（`__tests__/` 不使用）
- 統合: MSW でネットワークをモック（`src/testing/`）
- E2E: `tests/**/*.spec.ts`。critical path は **必ず `@smoke` タグ**（`pnpm run smoke` で抽出）
- CI は本番 build (`next start`) に Playwright を当てる → CSP / HSTS / X-Frame の後退は `tests/security-headers.spec.ts` で必ず落ちる

`pnpm generate route-segment` で生成された `@smoke` テストの**タグを剥がさない / 消さない**。

### 視覚ループ（VRT / Storybook test-runner）

「型が緑 = 完了」で報告しない。**UI を触ったら見た目も検証する**ためのレイヤーが2つある:

| レイヤー         | ツール                                            | 何を見る                                                                       | どこで落ちる      |
| ---------------- | ------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------- |
| ページ層 (VRT)   | Playwright `toHaveScreenshot()` (`tests/visual/`) | レイアウト崩れ / 主要ビュー全体                                                | pixel diff > 閾値 |
| ページ層 (a11y)  | `@axe-core/playwright` (`tests/a11y.spec.ts`)     | ハイドレーション後の WCAG 2.1 AA 違反（focus trap / aria-live / 動的 DOM など) | axe violation     |
| コンポーネント層 | `@storybook/test-runner` + `axe-playwright`       | 各 story の a11y / play 関数 / レンダーエラー                                  | axe 違反 / 例外   |
| 実行時パフォ層   | Lighthouse CI (`.lighthouserc.json`)              | LCP / CLS / TBT / a11y スコア / best-practices                                 | 閾値割れ          |

**全レイヤーが `verify` または CI で gate 化済み**（VRT/Storybook は `verify` 内、Playwright a11y は e2e job、Lighthouse は専用 workflow）。

#### VRT 運用

- baseline は `tests/visual/<spec>-snapshots/<name>-chromium-<platform>.png` に置かれ **コミット対象**
- 差分は `test-results/` に出る（gitignore 済み）
- **意図した UI 変更 → `pnpm exec playwright test tests/visual --update-snapshots` で更新してコミット**
- **崩れ → diff PNG を Read tool で開いて目視判定 → コードを直す**
- `tests/visual/home.spec.ts` は `test.fixme()` のテンプレ。実ページができたら fixme を外して baseline 生成
- baseline は **CI と同じ OS（Linux）で生成**するのが原則。macOS 開発機で `--update-snapshots` してそのままコミットすると CI で fail する → CI で `--update-snapshots` 付きジョブを手動 dispatch して baseline を再生成する
- 動的領域（時刻 / ランダム ID / 外部画像）は `data-vrt-mask` 属性を付けて `mask:` で除外

#### Storybook test-runner 運用

- `.stories.tsx` を書けば自動的に a11y / レンダー検証の対象になる（明示的な test 記述不要）
- a11y 違反は `eslint-disable` でも `parameters.a11y.disable` でも握りつぶさない → **デザイン側で直す**
- 特定 story でルールを緩めたい場合のみ `parameters.a11y.config` で axe options を上書き（PR 本文に理由）
- `play` 関数で interaction を書けば test-runner が assertion を回す → ユーザー操作のリグレッションも CI で落とせる

#### エージェントの作法

UI を触る変更（`.tsx` / `.css` / `.stories.*`）をしたら、完了報告の前に最低1回:

1. `pnpm run verify` を回す（Stop hook で自動だが、途中の確認にも使う）
2. VRT が落ちたら `test-results/**/diff.png` を Read で開く → 意図か事故か判定
3. Storybook test-runner の a11y 違反は CI 出力を読んで `axe-core` のルール名で直す

### Playwright Test Agents（specs/ → tests/ 自動生成パイプライン）

Playwright 1.56+ の Test Agents (planner / generator / healer) は `.claude/agents/` に配線済み。`.mcp.json` で `playwright-test` MCP サーバーが起動し、エージェントがブラウザを直接操作する:

- **planner** (`/agents playwright-test-planner`): 起動中のアプリを探索 → `specs/<feature>.md` に Markdown のテスト計画を出力
- **generator** (`/agents playwright-test-generator`): `specs/<feature>.md` を読んで `tests/<feature>.spec.ts` を生成・実行確認
- **healer** (`/agents playwright-test-healer`): 失敗テストを再現 → 現 UI に合わせてセレクタ・フローを修復

#### 運用ルール

- **テストディレクトリは `tests/`**（`e2e/` から rename 済み）。Test Agents の generate も `tests/` に書き出す
- **`specs/*.md` はコミット対象**（テスト計画は AI/人間どちらも読む契約書）
- **planner を本番 URL に向けない**。MCP は localhost のみで使う前提（`.mcp.json` の `--headless` で GUI なし）
- **generator が書いたコードは必ず人間/別エージェントがレビュー**。AI 生成テストの精度は 77–85%（記事ベース）。POM / `getByRole` 優先 / `data-testid` 命名規則は `.claude/agents/playwright-test-generator.md` 側で強制
- **healer は「壊れたセレクタ修復」専用**。仕様変更を勝手にテストへ反映させない（修復前後の意図の diff を PR 本文で説明）
- **`tests/seed.spec.ts`** は init-agents が置いたテンプレ。実テストが揃ったら消してよい

#### CI パイプライン

- `e2e` job は **4 shard 並列**（`--shard=N/4`）→ `e2e-report` job で blob を merge して 1 つの HTML report に
- `storybook` job は build + `test-storybook`（a11y/play 検証）まで CI で実行
- VRT baseline は **`.github/workflows/vrt-baselines.yml`** を手動 dispatch して Linux 環境で生成 → artifact ダウンロード → コミット

### Coverage 閾値

`vitest.config.ts` の `coverage.thresholds` で **lines / functions / branches / statements 60% を global で CI gate**。

- `perFile` は **意図的に off**（テンプレ段階）。新規ファイルが smoke 1本だけで CI を落とさない方が、テンプレ採用時の摩擦が小さい。コードベースに実テストが揃ったタイミングで `perFile: true` + 50% を有効化する
- 数字を **下げる PR は CI red flag** → PR 本文に理由必須
- 上げる方向の調整は自由（コードベース成長に合わせて 60 → 70 → 80 と段階的に）
- 100% は意図的にしない（テストしづらい分岐を消す動機が生まれて設計が歪む）

---

## 10. ログ / エラー

### ログ (pino)

- `console.*` 直書き禁止（ESLint error）→ `@/shared/lib/logger` のみ
- 引数順は console と逆: `logger.info({ userId }, "message")`
- リクエスト相関: RSC / Server Action / Route Handler では `getRequestLogger()`（`proxy.ts` の `x-request-id` と join）
- redact 済: `password` / `token` / `accessToken` / `refreshToken` / `apiKey` / `secret` / `authorization` / `cookie` / `set-cookie` / `email` / `phone` / `address` / `ip` / `ssn` / `*.body`
- 新しい秘匿フィールドは `logger.ts` の `redact.paths` に追加

### エラー

- 業務エラー = `AppError`（呼び出し側が握れる）／ プログラマーバグ = 素の `Error`（`error.tsx` まで bubble）
- I/O 境界（fetch / db / fs）でのみ `try/catch` → `captureError(...)` → `AppError` に詰め直す
- `error.tsx` / `ErrorBoundary` は **本番で `error.message` を画面に出さない**（`digest` のみ）
- `captureError` を経由せず `console.*` / `logger` で例外を握りつぶさない

### Sentry

- `captureError(...)` が pino と Sentry の両方に送る（`src/shared/observability/errorReporter.ts`）
- 設定: `sentry.server.config.ts` / `sentry.edge.config.ts` / `instrumentation-client.ts`（root） + `instrumentation.ts`（root の register hook）
- `sendDefaultPii: false` + `beforeSend` で `src/shared/observability/sentryRedact.ts` を経由 → user は id のみ、cookies / authorization / request.data / 機密 key を `[REDACTED]`
- `SENTRY_DSN` 未設定なら no-op（dev で安全）。`NEXT_PUBLIC_SENTRY_DSN` を設定すると CSP `connect-src` が自動で対応 origin を許可（`csp.ts`）
- Session Replay は **意図的に無効**（DOM 変化を録画する性質上、masking しても PII 漏れリスクが残る）。有効化したいときはチームでレビュー
- ソースマップ upload は `SENTRY_AUTH_TOKEN` がある時のみ実行（CI / dev は不要）
- ロート error 補足のため `src/app/global-error.tsx` が `Sentry.captureException` を呼ぶ → 削除しない

---

## 11. セキュリティ

実装は `next.config.ts` / `src/proxy.ts` / `src/shared/security/*` / `src/shared/auth/*` に集約。
**AI が事故りやすい所だけを禁則として残す**。

### CSP / 静的ヘッダ

- 静的ヘッダ（HSTS / X-Frame / Permissions-Policy / `poweredByHeader: false`）は `next.config.ts`
- **CSP は `src/proxy.ts` 経由のみ**（per-request nonce）。`next.config.ts` の CSP は触らない
- 外部依存（CDN / font / analytics）追加時は `src/shared/security/csp.ts` の `buildCsp()` を更新
- 本番 CSP に `'unsafe-eval'` を入れない（dev のみ）
- `script-src` に `'unsafe-inline'` を入れない。一方 `style-src 'unsafe-inline'` は **受容済み** — Tailwind v4 のストリーミング SSR がランタイム生成する inline `<style>` をクライアントに渡すため不可避。XSS は script-src 側で抑える方針
- `connect-src` は `'self'` + `NEXT_PUBLIC_SENTRY_DSN` の origin が自動で入る → Sentry 以外を追加するときは `buildCsp()` 内で明示
- 違反レポート: `CSP_REPORT_URI` を Sentry の security ingest URL に向ける（`https://<region>.sentry.io/api/<project>/security/?sentry_key=<key>`）→ `buildCsp()` が `report-uri` / `report-to` を、`proxy.ts` が `Reporting-Endpoints` / `Report-To` を自動で出す

`tests/security-headers.spec.ts`（`@smoke`）が CSP / HSTS / X-Frame / nonce を assertion → 緩める方向の変更は CI で落ちる。

### CSRF

`proxy.ts` が mutation の `Origin`（fallback: `Referer`）を allowlist 照合 → 不一致なら 403。
**`proxy.ts` の matcher から `/api` を除外しない**（CSRF / rate-limit が無効化される）。
Server Actions は Next 本体も同等チェックを行うが、Route Handler はこの層が唯一の防御。

`tests/csrf-rate-limit.spec.ts`（`@smoke`）が 403/429 を assertion → matcher 縮小 / proxy バイパスは CI で落ちる。

### Rate Limit

`proxy.ts` が mutation に sliding window（既定 20 req / 10s）。

- key の優先順位: **検証済み JWT `sub` (`u:<sub>`) → `x-forwarded-for` 先頭 (`ip:<addr>`) → `x-real-ip` → `anonymous`**。NAT/CGNAT 配下で同一 IP からの正規利用者を巻き込まないため、認証済みなら user-scoped に切り替わる
- JWT 検証は `src/shared/auth/jwtCookie.ts`（Node / Edge 両対応、`jose` の `createRemoteJWKSet` が JWKS を cold start で 1 回 fetch → 以後キャッシュ）。検証失敗 / 未ログインは silently IP fallback
- **バックエンドは env 自動切替**（`src/shared/security/rateLimit.ts`）:
  - `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` の **両方** がセットされていれば Upstash sliding window（全インスタンス共有・本番想定）
  - いずれか欠ければ in-memory bucket（per-instance・dev 専用）
  - 起動時に backend を確定するので、env 変更後はインスタンス再起動が必要
- `next.config.ts` の build-time guard が Upstash 未設定の本番 build を拒否（`NEXT_PHASE=phase-production-build` 時）。CI / dev で意図的に skip したい場合のみ `ALLOW_INMEMORY_RATELIMIT=true`（CI workflow が既にセット）
- Upstash 側の transient エラー（network / token rotation 中）では **fail-open**（許可）。1 つの Upstash 障害でプロダクト全体が落ちる方が高インパクトなので、レート制限は best-effort 扱い

### 認可

- Server Action / Route Handler の **冒頭で `await requireAuth()`**（雛形が強制）
- ロールチェック: `requireRole("admin")`（ロール配列は `AUTH_ROLES_CLAIM` で指定したクレームから読む。既定 `"roles"`。Cognito なら `cognito:groups`、Auth0 なら custom claim を指定）
- `pnpm run check:auth`（`verify` / `verify:fast` / CI で自動実行）が `"use server"` ファイルと `app/api/**/route.ts` の mutation handler に `requireAuth(` / `requireRole(` の呼び出しが無いと **fail**
- どうしても公開 endpoint にする場合は **ファイル先頭に `// auth:public — <理由>`** を書く（grep 可能なエスケープ）
- 実装は **generic JWT-in-cookie provider**（`src/shared/auth/requireAuth.ts` → `src/shared/auth/jwtCookie.ts`、`jose` で検証）。`AUTH_COOKIE_NAME`（既定 `session`）の httpOnly cookie に入った RS256 JWT を **署名 / iss / aud / exp** すべて検証
- 本番 build は `AUTH_JWT_ISSUER` / `AUTH_JWT_AUDIENCE` / `AUTH_JWT_JWKS_URL` が無いと throw（`next.config.ts`）→ auth 未配線のまま本番に出ない
- Auth0 / Clerk / Cognito / Firebase / Keycloak / Supabase / 自前 issuer のどれでも、env 3 つを差し替えれば乗る。即時失効が必要なら `jwtCookie.ts` を session-store 実装（Redis/DB lookup）に置換

### apiClient / SSRF

- features・shared の fetch は `@/shared/lib/apiClient` の `apiFetch()` のみ
- **ユーザー入力（URL / ホスト名）を fetch のターゲットに直接渡さない**
- 外部 URL（`http(s)://...`）が来た場合、server 側では `src/shared/security/fetchGuard.ts` が動的 import で発火し:
  - private / loopback / link-local / multicast IPv4 / IPv6 リテラルを即拒否（`169.254.169.254` 含む）
  - `ALLOWED_FETCH_HOSTS` allowlist（comma-separated）に一致しないホストを拒否
  - allowlist が空 ⇒ 外部ホスト全部拒否（fail-closed）
  - **DNS rebinding 対策**: allowlist 通過後、`dns.lookup(host, { all: true })` で解決した **全 A/AAAA レコード** を private 範囲チェック → 1つでも private に解決すれば拒否
- 失敗時は `SsrfBlockedError`（`AppError` サブクラス）が throw
- 残存リスク: TOCTOU（lookup と fetch の間に DNS record が flip される攻撃）— 完全に塞ぐには IP リテラル化が必要で TLS SNI / Host header と相性が悪いので受容
- client 側はブラウザ CORS が境界なのでこの check はスキップ

### サプライチェーン

- 依存追加 PR は `pnpm audit --prod --audit-level=high` が CI で走るが、**transitive な差分は人間がレビュー**
- `pnpm-lock.yaml` の差分が大きい PR は本文で理由を明示
- `postinstall` / `prepare` で実行スクリプトを増やす依存は警戒
- gitleaks が `.env` / AWS key 等の誤コミットを CI で検知
- **GitHub Actions は SHA ピン必須**（`actions/checkout@<sha> # v4.2.2` 形式）。tag 参照は mutable で改ざんリスクあり。Dependabot の `github-actions` エコシステムが SHA を週次で更新する
- **OSSF Scorecard** が `.github/workflows/scorecard.yml` で週次 + main push で走り、SARIF を Security タブにアップロード。スコア低下は供給網ベストプラクティス劣化のシグナル
- **脆弱性報告窓口は `.github/SECURITY.md`** — GitHub Private Vulnerability Reporting 経由。公開 issue で報告させない

### インシデント対応

- `x-request-id` で CloudWatch Logs Insights を引く → クエリ文・手順は `docs/runbook.md`
- 障害時に最初に見る Grafana / CloudWatch ダッシュボード URL は runbook 冒頭
- rate limit の手動解除 / Upstash バケット reset 手順も runbook
- 本番事故時の Sentry / CloudWatch / Upstash の確認順、担当の連絡先も runbook
- runbook が無い状態で「インシデント対応して」と AI に投げない（再現できない）

---

## 12. コミット / PR

- Conventional Commits 必須（`feat:` / `fix:` / `chore:`）— commitlint で強制
- pre-commit: `lint-staged`、pre-push: `verify:fast`（typecheck + lint + arch）
- `verify` 本体は CI（Storybook ビルド・full test 含む）
- UI を触った PR は `pnpm run smoke` も通してから上げる

---

## 13. コマンド

| 用途                | コマンド                  |
| ------------------- | ------------------------- |
| **完了前検証**      | **`pnpm run verify`**     |
| 反復検証            | `pnpm run verify:fast`    |
| 雛形                | `pnpm generate`           |
| Lint 自動修正       | `pnpm run lint:fix`       |
| 認可 lint 単体      | `pnpm run check:auth`     |
| ライセンス lint     | `pnpm run check:licenses` |
| コードベース解析    | `pnpm run audit:code`     |
| 単体テスト          | `pnpm test`               |
| coverage 付きテスト | `pnpm run test:coverage`  |
| smoke E2E           | `pnpm run smoke`          |
| アーキ図再生成      | `pnpm run arch:graph:md`  |
| バンドル解析        | `pnpm run analyze`        |

- `verify` = typecheck + lint + format:check + arch + knip + audit:code + check:auth + check:licenses + test:run + build-storybook + test-storybook
- `verify:fast` = typecheck + lint + arch + check:auth（pre-push / Stop hook）
- `audit:code` = Fallow による duplication / complexity / 変更コード差分監査（[§2.5](#25-静的解析レイヤー--何を何で見るか) 参照）
- `check:licenses` = production deps の SPDX を許可リストと突合（GPL/AGPL/SSPL を block）
- `arch:graph:md` = `docs/architecture.md` の Mermaid block を再生成。src/ をリストラした PR では実行して diff 確認

---

## 14. 禁則まとめ

**アーキテクチャ**

- `app/` をルート直下に置く（`src/app/` のみ）
- features 間の直接 import / `@/features/<name>/components/...` の深い import
- 「将来使うかも」での `shared/` 先回り昇格
- `process.env` 直読み → `env` / `serverEnv` 経由のみ
- features・shared での素の `fetch()` → `apiClient` を使う（RSC のみ例外）
- `middleware.ts` 新規作成（Next 16 では `proxy.ts`）

**コード品質**

- `any` の安易な使用（必要時は `// eslint-disable-next-line` + 理由）
- `console.*` 直書き → `logger` 経由
- lint / 型 / test を無効化して `verify` を通す
- 「動くはず」で完了報告
- vitest coverage 閾値（`vitest.config.ts` の `coverage.thresholds`）を **下げる方向の変更**（理由が PR 本文に無いもの）
- Fallow の duplication / complexity 警告を `// fallow-ignore` で握りつぶす（理由なし suppression は stale 検知で CI 落ち）
- Knip / depcruise / Fallow が重複して見えるからと **どれかを `verify` から外す**（[§2.5](#25-静的解析レイヤー--何を何で見るか) の判断理由を読む）

**Server Action / API**

- Server Action / Route Handler 冒頭で `requireAuth()` を呼ばない
- Server Action 内で `formData.get(...)` を zod 検証せず直接 DB / API に渡す
- `captureError` を経由せず例外を握りつぶす

**TanStack Query**

- query key にユーザー識別子を入れない（`["profile"]` のような短い key を書く）
- ログアウト時に `queryClient.clear()` を呼ばない
- `@tanstack/react-query-persist-client` / `query-async-storage-persister` / `query-sync-storage-persister` の import（ESLint で error）
- RSC で prefetch するとき per-request QueryClient（`React.cache`）を使わず singleton を共有する
- Mutation 後の `invalidateQueries` を忘れる

**セキュリティ**

- `next.config.ts` の CSP に手を入れる（CSP は `proxy.ts` 経由のみ）
- 本番 CSP / `script-src` に `'unsafe-eval'` / `'unsafe-inline'`（`style-src` の `'unsafe-inline'` のみ受容）
- `proxy.ts` の matcher から `/api` を再除外（CSRF / rate-limit が無効化）
- `ALLOW_INMEMORY_RATELIMIT=true` を CI 以外の本番 build パイプラインで使う（in-memory rate limit が本番に出る）
- ユーザー入力 URL を `apiFetch` / `fetch` のターゲットに直接渡す → SSRF / DNS rebinding は fail-closed だが、`ALLOWED_FETCH_HOSTS` を不要に広げる PR は理由を明示
- `error.tsx` / `ErrorBoundary` で本番に `error.message` を出す（`ErrorBoundary.test.tsx` が CI で assertion）
- `requireAuth()` を消した上に `// auth:public` を付けない（`check:auth` が CI で落とす）
- `src/shared/auth/jwtCookie.ts` の JWT 検証を bypass（`verifyJwt` を呼ばずに自前で payload を decode するなど）
- Sentry init で `sendDefaultPii: true` / `beforeSend` を外す / Session Replay を有効化（PII リスクが上がる）
- `src/app/global-error.tsx` を削除（Sentry の root error 補足が止まる）
- `.env*` のコミット（`.env.example` のみ）
