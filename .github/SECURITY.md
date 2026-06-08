# Security Policy

## Supported Versions

このリポジトリはテンプレートです。clone した派生プロジェクト側で「どのブランチ / バージョンをサポートするか」を改めて定義してください。テンプレ本体としては `main` の HEAD のみがサポート対象です。

## Reporting a Vulnerability

**公開 issue では報告しないでください。** 攻撃可能な状態のまま晒すことになります。

### 推奨ルート: GitHub Private Vulnerability Reporting

1. このリポジトリの **Security** タブを開く
2. **Report a vulnerability** を押す
3. 再現手順 / 影響範囲 / 想定される攻撃シナリオを記入

GitHub の private advisory として届くので、修正コミット・CVE 発行・公開タイミングまで一連で管理できます。

### フォールバック: メール

Security タブが使えない場合、リポジトリ管理者にメールで連絡してください。連絡先は派生プロジェクト側の `README.md` / `CODEOWNERS` を参照。

メール本文には最低限以下を含めてください:

- 影響を受けるバージョン / コミット SHA
- 再現手順（最小限の PoC）
- 想定されるインパクト（情報漏洩 / RCE / DoS / 認証バイパス など）
- 報告者の連絡先（公開 credit の希望可否を含む）

## Response SLA

| 段階                           | 目標時間         |
| ------------------------------ | ---------------- |
| 受領確認                       | 3 営業日以内     |
| 影響評価 / Severity 判定       | 7 営業日以内     |
| Critical / High の修正リリース | 30 日以内        |
| Medium / Low の修正リリース    | 次回定例リリース |

リソースの都合で遅延する場合は受領確認時点で再見積もりを返します。

## Scope

**対象**:

- このリポジトリのアプリケーションコード（`src/**`、`scripts/**`、`tests/**`）
- 設定ファイル（`next.config.ts`、`*.config.*`、CI workflow、Husky フック）
- 認証・CSRF・CSP・rate-limit・SSRF guard・ログ redact など [`AGENTS.md §11`](../AGENTS.md) で定義しているセキュリティ層

**対象外**:

- `node_modules/**` の脆弱性（→ `pnpm audit` / Dependabot / CodeQL / OSSF Scorecard で別途追跡）
- 派生プロジェクトの実装ミス（fork 側で対応）
- ソーシャルエンジニアリング / 物理セキュリティ

## Disclosure Policy

Coordinated disclosure を基本方針とします:

1. 報告者と修正タイムラインを合意
2. 修正をマージ・リリース
3. CVE / GHSA を発行（必要に応じて）
4. 公開アドバイザリで報告者を credit（希望者のみ）

## Hall of Fame

Critical / High の報告者は希望に応じてこのセクションに記載します。
