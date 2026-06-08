# Architecture graph

`src/` の依存グラフ。GitHub が Mermaid を render するので、ブラウザで開くだけで読める。

**生成方法**: `pnpm run arch:graph:md`
**自動生成**: このファイルは手動 commit 対象。スクリプトを実行して差分を確認、意図したら commit する。
**完全な SVG が欲しいとき**: `brew install graphviz && pnpm run arch:graph` で `arch.svg` を生成 (gitignore 対象)。

依存方向の規約: `app → features → shared` のみ (詳細は [`AGENTS.md §2`](../AGENTS.md))。
矢印が逆向きに伸びていたら CI (`pnpm run arch`) が落ちる。

```mermaid
flowchart LR

subgraph 0["src"]
subgraph 1["app"]
subgraph 2["api"]
subgraph 3["health"]
4["route.ts"]
end
end
5["error.tsx"]
D["global-error.tsx"]
E["layout.tsx"]
F["globals.css"]
L["loading.tsx"]
M["manifest.ts"]
N["not-found.tsx"]
P["page.tsx"]
Q["robots.ts"]
R["sitemap.ts"]
end
subgraph 6["shared"]
subgraph 7["errors"]
8["ErrorBoundary.tsx"]
11["AppError.ts"]
18["ErrorBoundary.test.tsx"]
end
subgraph 9["observability"]
A["errorReporter.ts"]
1B["sentryRedact.ts"]
end
subgraph B["lib"]
C["logger.ts"]
K["reactQuery.ts"]
19["apiClient.ts"]
end
subgraph G["config"]
H["env.ts"]
O["paths.ts"]
T["serverEnv.ts"]
end
subgraph I["providers"]
J["Providers.tsx"]
end
subgraph U["security"]
V["csp.ts"]
W["csrf.ts"]
X["rateLimit.ts"]
1A["fetchGuard.ts"]
end
subgraph Y["auth"]
Z["jwtCookie.ts"]
10["requireAuth.ts"]
end
subgraph 12["components"]
subgraph 13["ui"]
14["Button.stories.tsx"]
15["Button.tsx"]
end
end
subgraph 16["utils"]
17["cn.ts"]
1E["cn.test.ts"]
end
subgraph 1C["types"]
1D["index.ts"]
end
end
S["proxy.ts"]
subgraph 1F["testing"]
subgraph 1G["mocks"]
1H["browser.ts"]
1I["handlers.ts"]
1J["server.ts"]
end
1K["setup.ts"]
1L["test-utils.tsx"]
end
end
5-->8
8-->A
A-->C
D-->8
E-->F
E-->H
E-->J
J-->K
M-->H
N-->O
Q-->H
R-->H
S-->T
S-->V
S-->W
S-->X
W-->H
W-->T
X-->Z
10-->Z
10-->T
10-->11
14-->15
15-->17
18-->8
19-->H
19-->11
19-->1A
1A-->T
1E-->17
1H-->1I
1J-->1I
1K-->1J
```
