---
sprint: "sync-gsms-perf"
path: "Refactor"
created: "2026-12-14"
req: ".ai_state/docs/requirements/sync-gsms-perf.md"
roadmap: ""
item: ""
base_commit: "55b241b"
review_ignore: []
---

# Design — sync-gsms-perf（gsms-app 基础层优化回流）

## 背景

见 req。用户只要优化回流（「如果是优化代码可以同步」）。quantum-apps 是多端基础包：Capacitor 原生壳、设备能力、quantum 登录页视觉都保留。

## 方案

| 项 | 选择 | 备选与不选理由 |
|---|---|---|
| 移植方式 | 以 gsms-app 对应提交为参照逐项移植，按 quantum-apps 现有结构落地；涉及 Capacitor 的地方保留原生分支（gsms 删掉的 capacitorChunks / 插件归属识别在这里继续保留，并与新的首屏守卫共存） | 整文件覆盖：会删掉原生能力 |
| 请求层 | H5 用原生 fetch，zod / Capacitor 等移出首屏，超时用例 | — |
| 首屏 | modulepreload 登录模块图、合并 <1 KB 碎 chunk、首屏请求数 / 最小 chunk / 总量守卫、登录样式随 HTML 发起、构建清单不进部署目录、修 CSS 嵌套警告 | — |
| 静态首帧 | 用 quantum-apps 自己登录页的头部（不是政务头图）生成静态首帧，规则同 gsms：无会话标记且路由为根 / 登录才显示，React 接管、错误页挂载时撤，资源加载失败不撤 | 不做：LCP 留在 React 挂载之后 |
| 稳定性 | guardPage 最外层 ErrorBoundary（包住守卫 hook），错误页 Fallback 挂载时撤首帧 | — |
| 配色 / 预算 | 配色 token 单一来源；首屏预算只看 config/h5-budget.json，按实测收紧（取实测值向上取整到 1 KB 内的数，写明） | — |
| 不同步 | 政务业务页、政务登录页视觉、新增 UI 组件（Card、Sheet、Timeline 等）、删除原生壳 | 用户只要优化 |

## 验收标准

- AC1: H5 请求走原生 fetch，等待响应头期间超时会中止并返回超时错误；zod 与 Capacitor 插件不在首屏。验证: athena run --covers AC1 -- npm test -- tests/platform/http-h5.test.ts
- AC2: build:h5:test 产物的 index.html 对首屏全部 JS chunk 都有 modulepreload 或 script，首屏 JS 请求 ≤ 5、无 gzip 后 <1 KB 的首屏 chunk，构建清单不在 dist/h5 里，构建输出没有 nested style rule 与 dynamic import 警告；缺漏时构建检查失败。验证: athena run --covers AC2 -- npm test -- tests/scripts/h5-preload.test.ts
- AC3: 无会话标记打开根路径或登录页时，HTML 和 CSS 到达即画出与 React 版一致的 quantum 登录页头部；有会话标记或深链不显示；React 接管或错误页挂载时撤，资源加载失败不撤；守卫 hook 或页面渲染抛错时显示错误页。验证: athena run --covers AC3 -- npm test -- tests/scripts/h5-static-shell.test.ts
- AC4: 首屏 JS gzip -9 低于基线 131311 B，h5-budget.json 是唯一预算来源并按实测收紧；Capacitor 插件仍按需加载、原生构建入口保留。验证: athena run --covers AC4 -- npm run build:h5:test
- AC5: 同条件（150ms RTT / 1.6 Mbps / CPU 4×，390×844，5 次中位数）登录页 LCP ≤ 800 ms（基线 1716），传输不高于基线 126.7 KB；真实后端下 admin 登录成功进入首页。验证: athena run --covers AC5 -- grep -F -q -- '- AC5（sync-gsms-perf）：通过' .ai_state/docs/verification/sync-gsms-perf-browser.md
- AC6: 全部质量门禁通过。验证: athena run --covers AC6 -- npm run verify

## 允许写集

`src/`、`tests/`、`config/`、`scripts/`、`.prettierignore`、`.stylelintrc.json`（仅为配色单一来源所需）。

## 不做

- 不删原生壳与设备能力；不改 quantum 登录页视觉；不加新 UI 组件；不改后端；不加运行时依赖；依赖不降级。
- 不推送（quantum-apps 推送另行向用户确认）。
