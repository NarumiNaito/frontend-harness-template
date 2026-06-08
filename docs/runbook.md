# Runbook — インシデント対応 / オンコール手順

> このドキュメントの目的は **3am に叩き起こされた人間が迷わず動ける** こと。
> 推測・調査・「たぶんこう」を全部 **絶対パス・絶対 URL・コピペ可能なコマンド** に落とす。
>
> 未設定の項目は `TODO(<owner>):` を残す。URL を知らないまま runbook を書かない。

---

## 0. 最初の 60 秒（症状別フローチャート）

| 症状                       | 最初に見る                                     | 次のセクション   |
| -------------------------- | ---------------------------------------------- | ---------------- |
| サイトが 5xx を返す        | [§1 サービス健全性](#1-サービス健全性)         | §3 / §4          |
| ログインできない           | [§5 認証](#5-認証-requireauth--session)        | §1               |
| 一部ユーザーだけ遅い・壊れ | [§6 ログ相関](#6-ログ相関-x-request-id)        | §1               |
| 大量 429 / API ブロック    | [§7 rate limit 暴発](#7-rate-limit-暴発--解除) | —                |
| CSP 違反で画面が真っ白     | [§8 CSP](#8-csp-違反でページが壊れた)          | —                |
| 機密漏洩疑い・誤コミット   | [§9 secret 漏洩](#9-secret-漏洩疑い)           | 即 §10 連絡先    |
| 何が起きてるか不明         | [§1 サービス健全性](#1-サービス健全性)         | 落ち着いて §6 へ |

---

## 1. サービス健全性 — 最初に開くダッシュボード

開く順番は **上から**。タブを 3 つまとめて開いて、各 60 秒以内に「正常 / 異常 / わからない」だけ判定する。

1. **アプリ稼働率 / レイテンシ**
   - URL: `TODO(infra): Grafana / CloudWatch ダッシュボード URL`
   - 見る指標: 5xx 率、p95 レイテンシ、RPS、cold start 数
2. **エラー集約（Sentry / CloudWatch Logs Insights）**
   - URL: `TODO(infra): https://<org>.sentry.io/projects/<project>/?environment=production` を埋める
   - フィルタ: 直近 15 分、`environment:production`
   - 配線確認: `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` が本番環境変数にセットされているか（未設定だと no-op で何も飛ばない）
3. **Upstash Redis（rate limit のバックエンド）**
   - URL: `TODO(infra): Upstash コンソール URL`
   - 見る指標: command/sec、エラー率、メモリ使用率

> URL が `TODO` のままで「インシデント対応して」と AI に投げない。再現できない。

---

## 2. デプロイ周り — 直前のリリースを疑う

事故の 6 割は **直前のデプロイ** が原因。

```bash
# 最新の prod デプロイ ID と diff
gh release list --limit 5
gh pr list --state merged --base main --limit 10

# ロールバック手順
TODO(infra): 実際のデプロイ基盤（Vercel / AWS Amplify / 自前 ECS / etc.）に応じた
           ロールバックコマンドをここに書く。
           例: vercel rollback <deployment-id>
              aws amplify start-deployment --branch-name main --source-url <s3-url>
```

ロールバック判断基準:

- 5xx 率が直前の 10 倍以上
- p95 レイテンシが 2 倍以上
- 直前デプロイから 30 分以内に発生

迷ったらロールバック。原因究明はその後で。

---

## 3. CloudWatch Logs Insights — クエリ集

ログは `@/shared/lib/logger`（pino）から JSON 構造化で出る。検索キーは `x-request-id` 相関を最優先。

### 3.1 特定 request-id を全て引く

```
fields @timestamp, @message
| filter requestId = "REPLACE-WITH-X-REQUEST-ID"
| sort @timestamp asc
| limit 200
```

### 3.2 直近 15 分のエラー集計

```
fields @timestamp, level, msg, err.name, err.message, requestId, scope, route
| filter level >= 50
| stats count() by err.name, err.message
| sort count desc
```

### 3.3 特定ユーザーの直近アクション

```
fields @timestamp, msg, requestId, scope, route
| filter userId = "REPLACE-WITH-USER-ID"
| sort @timestamp desc
| limit 100
```

### 3.4 SSRF ブロック発火を確認

```
fields @timestamp, err.message, requestId, scope
| filter err.name = "SsrfBlockedError"
| stats count() by err.message
| sort count desc
```

### 3.5 CSRF / rate limit のブロック傾向

`proxy.ts` は 403 / 429 を返すが、現状 body にしか理由を出していない。
将来 logger を `proxy.ts` に追加したら、ここに `level=warn, scope="proxy"` のクエリを追記する。

---

## 4. Sentry — 確認順序

1. **Issue 一覧** → `environment:production` で直近 1 時間でフィルタ
2. 上位 Issue の **events** タブ → 同じ stack trace を持つイベントが何件か
3. **breadcrumbs** で直前のユーザー操作を確認
4. event の `tags.scope` → `captureError({ scope: ... })` で打った識別子で絞り込み
5. event 詳細の `user.id` → JWT の `sub`。**email / phone / cookies / authorization は `beforeSend` で redact 済み**（`src/shared/observability/sentryRedact.ts`）

PII 配線の二重チェック:

- `sendDefaultPii: false` が全 init で立っているか（`sentry.server.config.ts` / `sentry.edge.config.ts` / `instrumentation-client.ts`）
- `beforeSend` で `redactSentryEvent` を呼んでいるか
- Sentry コンソール側 **Settings → Security & Privacy** で「Prevent Storing of IP Addresses」「Scrub Data」「Scrub Defaults」が有効か

CSP 違反レポートも同じ Sentry プロジェクトの **Security Headers** ingest に流れる（§8）。

---

## 5. 認証 — `requireAuth()` / JWT cookie

実装: **generic JWT-in-cookie provider**（`src/shared/auth/requireAuth.ts` + `src/shared/auth/jwtCookie.ts`、`jose`）。
`AUTH_COOKIE_NAME`（既定 `session`）の httpOnly cookie に入った RS256 JWT を、`AUTH_JWT_ISSUER` / `AUTH_JWT_AUDIENCE` / `AUTH_JWT_JWKS_URL` で署名 / iss / aud / exp を全部検証。

> このテンプレは provider 非依存。Auth0 / Clerk / Cognito / Firebase / Keycloak / Supabase / 自前 issuer のどれを使っていても §5.x は同じ手順で動くが、IdP コンソール側の操作は採用 provider 固有。`TODO(template):` 部分を該当 provider に合わせて埋める。

### 5.1 「ログインできない」が来たら

1. **IdP コンソール** で発行側のステータスを確認
   - `TODO(template): IdP コンソール URL（例: Auth0 dashboard / Clerk dashboard / AWS Cognito console）`
2. IdP のステータスページ
   - `TODO(template): provider のステータスページ URL（例: https://status.auth0.com / https://status.clerk.com / https://health.aws.amazon.com/health/status）`
3. Sentry → `scope:requireAuth` で検索（直近 15 分）→ 全ユーザーで失敗していれば JWKS 取得 or 設定不一致
4. 設定確認（**変更不要なら触らない**）:
   - 本番環境変数の `AUTH_JWT_ISSUER` / `AUTH_JWT_AUDIENCE` / `AUTH_JWT_JWKS_URL` が現行 IdP と一致しているか
   - クライアントが cookie にセットしている JWT の `iss` / `aud` が env と一致しているか（ブラウザ DevTools → Application → Cookies → `AUTH_COOKIE_NAME` の値を jwt.io にコピペして claim を確認）
   - JWKS URL がブラウザから 200 で返るか

### 5.2 session を強制的に切る（全ユーザー）

`TODO(template): 採用 IdP の全体強制ログアウト手順。代表的な選択肢:`

- Auth0: Dashboard → Applications → 該当 App → Connections → Reset signing key（既存 JWT 全失効）
- Clerk: Dashboard → Sessions → Revoke all sessions
- Cognito: AWS console → User Pool → App integration → App client → Sign users out / Signing Key rotate
- 自前 issuer: signing key を rotate、JWKS endpoint を更新

key を rotate すると既存 JWT が即無効化される → ログアウト導線が無いユーザーは強制再ログイン。

### 5.3 特定ユーザーを admin 権限で BAN

Sentry の `user.id`（= JWT `sub`）でユーザー特定 → IdP コンソールで該当ユーザーを disable / block。

`TODO(template): 採用 IdP の個別 BAN 手順`

**注意**: このテンプレのデフォルトは「JWT exp に任せる」方針なので、disable 後も exp 切れまでは既存 JWT が動く（最大 exp の長さ）。即時失効が必須なら `src/shared/auth/jwtCookie.ts` に Upstash 経由の revocation list を追加するか、session-store 方式に置換する（AGENTS.md §11 参照）。

---

## 6. ログ相関 — `x-request-id`

`src/proxy.ts:63` が **全リクエストに `x-request-id` を付与**（既存ヘッダがあれば再利用、無ければ UUID v4）。

- response header にもエコーされる → ブラウザの devtools → Network → Response Headers から拾える
- ユーザー報告で「壊れたページの URL」だけ来たら、本人に **Network タブから `x-request-id` 値** を聞く
- それを §3.1 のクエリに突っ込めば、その 1 リクエストに紐づくバックエンドログが全部出る

> redact 済みフィールド: `password` / `token` / `accessToken` / `refreshToken` / `apiKey` / `secret` / `authorization` / `cookie` / `set-cookie` / `email` / `phone` / `address` / `ip` / `ssn` / `*.body`（`src/shared/lib/logger.ts` 参照）
> 新しい秘匿フィールドが増えたら `redact.paths` に追加してから commit。

---

## 7. Rate Limit 暴発 / 解除

`src/proxy.ts:20` の `MUTATION_LIMIT = { limit: 20, windowMs: 10_000 }` が per-IP で発火。
**現状の rateLimit.ts は in-memory** → Lambda インスタンスごとに別カウント。本番では Upstash に差し替え済み前提（`next.config.ts:72` が build 時に強制）。

### 7.1 特定 IP の手動解除（Upstash 配線後）

```bash
TODO(infra): Upstash CLI または管理コンソールから該当 key を DEL する手順。
           key 形式は `${clientKey}:${method}`。
           例: redis-cli -u $UPSTASH_REDIS_REST_URL DEL "1.2.3.4:POST"
```

### 7.2 全体 reset（緊急時のみ）

Upstash コンソール → 該当 DB → **Flush DB**。**全ユーザーの counter が消える** ので、悪意あるトラフィックが続いている最中にやらない。

### 7.3 limit を一時的に緩める

`proxy.ts:20` の `MUTATION_LIMIT` を上げて hotfix デプロイ。**PR 本文に理由 + 戻す期日を必ず書く**。回避目的の恒久緩和は禁止（AGENTS.md §14）。

---

## 8. CSP 違反でページが壊れた

新しい CDN / font / analytics 依存を入れたら、CSP の allowlist 更新を忘れて画面が真っ白、というのが典型パターン。

### 8.1 違反ログを見る

`CSP_REPORT_URI` が設定されていれば、違反は `report-uri` / `report-to` 経由で Sentry にレポートされる。
未設定 → `next build` で警告が出る。**未設定のまま本番に出さない**。

- 受け先: Sentry の Security Headers ingest URL
  `https://<region>.sentry.io/api/<project-id>/security/?sentry_key=<public-key>`
- 該当 URL は Sentry コンソール → Settings → Projects → 該当 project → **Security Headers** で取得
- 取得後 `CSP_REPORT_URI` を本番環境変数にセット → 再デプロイ
- Sentry → Issues → タグで `level:security-csp` で絞り込むと CSP 違反だけ見られる

### 8.2 開発時の確認

```bash
pnpm dev
# ブラウザ devtools → Console → CSP 違反は赤いエラーで出る
# Network → Response Headers → Content-Security-Policy を直接見る
```

### 8.3 修正

`src/shared/security/csp.ts` の `buildCsp()` に該当 directive を追加。

- 例: Stripe を入れたら `script-src` と `connect-src` と `frame-src` に `https://js.stripe.com` `https://api.stripe.com` を追加
- 本番 CSP に `'unsafe-eval'` を入れない（dev のみ許可）
- `'unsafe-inline'` を script に入れない

`tests/security-headers.spec.ts` が CSP 後退を CI で落とす。

---

## 9. Secret 漏洩疑い

**最優先タスク**。他の調査は後回しでいい。

### 9.1 即時アクション（10 分以内）

1. **漏洩した secret を特定** → 何が、どこに、いつから
2. **ローテーション**:
   - `AUTH_SECRET` / `DATABASE_URL` パスワード / 外部 API key — 該当プロバイダのコンソールで即 revoke
   - `UPSTASH_REDIS_REST_TOKEN` — Upstash コンソールから rotate
   - GitHub Actions secrets — `gh secret set <NAME>` で上書き
3. **本番デプロイで新しい値を流し込む**（§2 のデプロイ手順）

### 9.2 影響範囲の調査

```bash
# git history に残っているか
gitleaks detect --source . --no-banner

# 過去 commit に居る場合の対処
TODO(infra): BFG Repo-Cleaner or git filter-repo の手順。
           注意: force-push は main では絶対やらない（共同作業者の commit が壊れる）。
           漏洩 secret を rotate するのが先、history 削除は後。
```

### 9.3 連絡

§10 の SECURITY オンコールに即連絡。判断を一人で抱え込まない。

---

## 10. 連絡先 / エスカレーション

| 役割                 | 連絡先                        | 連絡条件                                    |
| -------------------- | ----------------------------- | ------------------------------------------- |
| プロジェクトオーナー | `TODO: 名前 / Slack / メール` | 本番ダウン 30 分超 / 顧客影響               |
| Security オンコール  | `TODO: 名前 / Slack / メール` | 漏洩疑い / 不正アクセス / SSRF 発火パターン |
| Infra オンコール     | `TODO: 名前 / Slack / メール` | Upstash / DB / デプロイ基盤の障害           |
| 法務 / プライバシー  | `TODO: 名前 / メール`         | PII 漏洩確定時（GDPR / 個人情報保護法）     |

Slack インシデントチャンネル: `TODO(infra): #incidents チャンネル URL`

---

## 11. このドキュメント自体のメンテ

- 新しい外部システムを wire up したら（Sentry / Upstash / Auth プロバイダ）、**該当セクションの `TODO(infra):` を即埋める**
- 実際にインシデント対応をしたら、そこで詰まった箇所を新規セクションとして追加する（「次に同じことが起きた人が迷わない」が唯一の品質基準）
- AGENTS.md §11「インシデント対応」が runbook を参照しているので、URL を変えるときは AGENTS.md 側のリンクも更新する
