# Contributing

このリポジトリはテンプレートです。日々の開発フローと、テンプレ自体を fork して改善するときの両方をカバーします。

外部から PR を投げる前に、**[AGENTS.md](./AGENTS.md)** を一読してください。`AGENTS.md` がプロジェクトの権威ドキュメントで、`CLAUDE.md` / `.github/copilot-instructions.md` も中身は同じものを参照しています。

---

## 0. 開発を始める前に

### 必要な道具

- Node.js **22.22.3**（`.nvmrc` で固定。`nvm use` で揃う）
- pnpm **11.5.1**（`packageManager` で固定。`corepack enable && corepack prepare pnpm@11.5.1 --activate`）
- macOS / Linux を想定。Windows は WSL2 経由を推奨

### セットアップ

```bash
nvm use
corepack enable && corepack prepare pnpm@11.5.1 --activate
pnpm install
cp .env.example .env.local
pnpm exec playwright install --with-deps    # E2E を触るとき
pnpm exec msw init public/ --save           # MSW を触るとき
pnpm dev
```

---

## 1. ブランチと PR の流れ

```
main から feat/fix branch を切る
   ↓
変更 → pnpm run verify が緑 → コミット (Conventional Commits)
   ↓
push → pre-push の verify:fast が走る
   ↓
PR を開く (テンプレートの checklist を埋める)
   ↓
CI が validate / security / build / e2e / storybook / codeql / lighthouse / scorecard / dependency-review / pr-title / sbom を回す
   ↓
レビュー + CI 緑 → squash merge
```

- ブランチ名: `feat/<area>` `fix/<area>` `chore/<area>` `docs/<area>`
- 直接 `main` に push しません（ブランチ保護想定）
- **PR タイトルも Conventional Commits 形式**（squash merge 時に最終コミットメッセージになるため、`.github/workflows/pr-title.yml` で CI 強制）

### Conventional Commits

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

`commit-msg` フックで commitlint が、CI でも commitlint + PR title が二重検証します。

---

## 2. コードの書き方

### アーキテクチャ

```
src/app       ルーティング専用 (page / layout / route)
src/features  機能モジュール (api / actions / components / hooks / stores / types / utils)
src/shared    全体共有 (ui / lib / config / auth / security / observability ...)
src/testing   test-utils / MSW
tests/        Playwright
```

依存方向: **`app → features → shared` のみ**。詳細は [`AGENTS.md §2`](./AGENTS.md)。

### 新規ファイルは雛形から

```bash
pnpm generate     # feature / component / route-segment
```

手書きで雛形を作らない。命名・構造が揺れる原因。

### 完了前検証

PR を開く前に必ず:

```bash
pnpm run verify          # 完了前検証 (typecheck + lint + format + arch + knip + audit + auth-check + test + Storybook)
pnpm run verify:fast     # 反復用 (typecheck + lint + arch + check:auth)
```

UI を触った場合は加えて:

```bash
pnpm run smoke           # @smoke タグの Playwright のみ
```

### テストポリシー

- 単体 / 結合: 対象と同階層に `Foo.test.tsx` / `useFoo.test.ts`
- 統合: MSW でネットワークをモック (`src/testing/`)
- E2E: `tests/**/*.spec.ts`。critical path は `@smoke` タグ
- VRT baseline は **CI と同じ Linux** で生成（`.github/workflows/vrt-baselines.yml` を手動 dispatch）
- coverage 閾値（global 60%）を**下げる** PR は本文で理由を明示

---

## 3. PR チェックリスト（テンプレ）

`.github/PULL_REQUEST_TEMPLATE.md` の checklist を消さずに埋めてください。要点:

- [ ] `pnpm run verify` がローカルで通る
- [ ] UI 変更がある場合は `pnpm run smoke` も通した
- [ ] スクリーンショット/動画を貼った（UI 変更の場合）
- [ ] 外部ホスト追加時は `src/shared/security/csp.ts` の `buildCsp()` を更新した
- [ ] 新しい env var を追加した場合は `.env.example` と `src/shared/config/{env,serverEnv}.ts` を更新した
- [ ] 機械強制ルールを緩める PR は理由を本文に書いた（[AGENTS.md §14](./AGENTS.md) の禁則参照）

---

## 4. セキュリティ

脆弱性報告は公開 issue ではなく **[GitHub Private Vulnerability Reporting](./.github/SECURITY.md)** から。

セキュリティ層に手を入れる PR（`src/proxy.ts` / `src/shared/auth/*` / `src/shared/security/*` / `next.config.ts` の CSP / `eslint.config.mjs` の TanStack Query 禁則）は CODEOWNERS で必須レビュアが付きます。

---

## 5. 依存追加

- 新規依存追加 PR は `dependency-review-action` が自動でレビューします（脆弱性 + ライセンス）
- `pnpm-lock.yaml` の差分が大きい PR は本文で理由を明示
- 新しいパッケージが `postinstall` / `prepare` で何かを実行する場合は、**`package.json` の `pnpm.onlyBuiltDependencies` 配列に明示的に追加**しないと install 時にスクリプトが skip されます（[`.npmrc`](./.npmrc) の supply chain hardening 参照）

---

## 6. ドキュメントの更新

このテンプレ自体に手を入れたら:

- 機械強制で落ちるルールは **`AGENTS.md` に書かない**（CI / lint で十分）
- 「機械が落とせない判断系」「事故ったら致命的な禁則」だけ `AGENTS.md` に追加
- 新しい script / workflow / hook を足したら `README.md` と `docs/template-checklist.md` を追従
- 外部システム参照（Linear / Grafana / Slack 等）を増やしたら `docs/runbook.md` に追加

---

## 7. テンプレ採用者へ

このテンプレを clone して新プロジェクトを立ち上げる場合は **[docs/template-checklist.md](./docs/template-checklist.md)** を順に消化してください。`TODO(template):` で grep すると未消化箇所が出ます。
