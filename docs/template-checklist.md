# Template Checklist

このテンプレを clone した直後にやることリスト。`TODO(template):` でコード内 grep 可能。

```bash
# 進捗確認
git grep -n "TODO(template):"
```

---

## 0. プロジェクト初期化（5 分）

- [ ] `package.json` の `name` をプロジェクト名に変更
- [ ] `.env.example` を `.env.local` にコピー
- [ ] `README.md` 冒頭をプロジェクト固有の説明に書き換え
- [ ] `NEXT_PUBLIC_APP_NAME` / `NEXT_PUBLIC_APP_URL` を `.env.local` で設定
- [ ] `pnpm install && pnpm dev` で起動確認

---

## 1. 認証 — IdP を選んで wire up（30 分）

デフォルトは **generic JWT-in-cookie**（`src/shared/auth/jwtCookie.ts`、`jose` で検証）。
RS256 + JWKS が出せる IdP なら何でも乗る。

- [ ] IdP を選ぶ（Auth0 / Clerk / Cognito / Firebase / Keycloak / Supabase / 自前）
- [ ] `.env.local` に下記を設定（`.env.example` にプロバイダ別サンプルあり）
  - `AUTH_JWT_ISSUER`
  - `AUTH_JWT_AUDIENCE`
  - `AUTH_JWT_JWKS_URL`
  - 必要なら `AUTH_COOKIE_NAME`（既定 `session`）
  - 必要なら `AUTH_ROLES_CLAIM`（既定 `roles`、Cognito なら `cognito:groups`）
- [ ] ログインフロー実装（IdP の SDK or OAuth flow → cookie に JWT を `httpOnly; Secure; SameSite=Lax` でセット）
- [ ] ログアウトフロー実装（cookie 削除 + クライアント側 `queryClient.clear()` を呼ぶ — AGENTS.md §7 参照）
- [ ] `requireAuth()` が動くことを確認（適当な Server Action で呼んでみる）

**即時失効 / BAN が必要な場合**: デフォルトは「JWT exp に任せる」方針。短い exp（15 分推奨）+ refresh cookie で運用。即時失効が必須なら `jwtCookie.ts` を session-store 実装に置換するか、Upstash で revocation list を持つ（AGENTS.md §11、docs/runbook.md §5.3 参照）。

---

## 2. Rate Limit を Upstash に切替（必須・本番出す前）

デフォルトの `src/shared/security/rateLimit.ts` は in-memory。Lambda インスタンス毎に別カウントで本番では実質防御なし。`next.config.ts` の build guard が `UPSTASH_REDIS_REST_URL` / `_TOKEN` 無しの本番 build を拒否する。

- [ ] Upstash アカウント作成 → Redis DB 作成
- [ ] `.env.local` に `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`
- [ ] `pnpm add @upstash/ratelimit @upstash/redis`
- [ ] `src/shared/security/rateLimit.ts` の `consume()` を `@upstash/ratelimit` 実装に差し替え（ファイル冒頭のコメントに手順あり）
- [ ] in-memory の `buckets` Map と `gc()` を削除

---

## 3. Sentry を wire up（推奨）

- [ ] Sentry プロジェクト作成
- [ ] `.env.local` に `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN`
- [ ] Settings → Security & Privacy で「Prevent Storing of IP Addresses」「Scrub Data」「Scrub Defaults」を有効化
- [ ] Settings → Projects → 該当 project → Security Headers から CSP report URL を取得
- [ ] `.env.local` の `CSP_REPORT_URI` にセット
- [ ] ソースマップ upload を有効化する場合: `SENTRY_ORG` / `SENTRY_PROJECT` / `SENTRY_AUTH_TOKEN`
- [ ] `instrumentation-client.ts` / `sentry.server.config.ts` の `tracesSampleRate` を本番想定に調整（既定だとコスト爆発する場合あり）

---

## 4. インフラ / Runbook の TODO 埋め

`docs/runbook.md` を grep:

```bash
grep -n "TODO(infra):" docs/runbook.md
grep -n "TODO(template):" docs/runbook.md
```

- [ ] §1 ダッシュボード URL（Grafana / CloudWatch / Upstash）
- [ ] §2 デプロイ基盤に応じたロールバック手順
- [ ] §5 採用 IdP のコンソール / ステータスページ URL
- [ ] §7 Upstash CLI / コンソールから rate-limit key を消す手順
- [ ] §9 git history からの secret 除去手順
- [ ] §10 連絡先 / Slack #incidents チャンネル URL

> runbook の TODO を埋めずに「インシデント対応して」と AI に投げない（AGENTS.md §11）。

---

## 5. CI / デプロイ

- [ ] GitHub Actions secrets に本番 env をセット
- [ ] デプロイ基盤を決める（Vercel / AWS Amplify / 自前 ECS / etc.）
- [ ] `.github/workflows/ci.yml` の `validate` / `security` / `build` / `e2e` / `e2e-report` / `storybook` ジョブと、`codeql.yml` / `lighthouse.yml` / `scorecard.yml` / `dependency-review.yml` / `pr-title.yml` / `sbom.yml` が通ることを確認
- [ ] `.github/workflows/ci.yml` を編集してデプロイジョブを追加（or 別ワークフロー）
- [ ] `pnpm audit --prod --audit-level=high` が落ちないことを確認
- [ ] Dependabot 設定（`.github/dependabot.yml`）を見直し

---

## 6. 機能開発の入り口

雛形は **必ず** plop から生成:

```bash
pnpm generate         # feature / component / route-segment
```

- `src/features/<name>/` を直接手書きしない（命名・構造が揺れる）
- 詳細は `AGENTS.md`

---

## このチェックリスト自体のメンテ

このテンプレを使って新規プロジェクトを立ち上げる過程で詰まったら、その項目をここに追加する。「次に同じテンプレを clone した人が迷わない」が品質基準。
