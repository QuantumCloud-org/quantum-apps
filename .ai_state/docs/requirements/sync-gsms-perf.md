# sync-gsms-perf：把 gsms-app 的基础层优化同步回 quantum-apps

用户 2026-12-14：「登录和基础层改了写神马啊，是优化吗，如果是优化代码可以同步」。只同步优化（性能、稳定性、守卫），不同步政务业务、政务登录页视觉、新增 UI 组件；quantum-apps 仍是多端基础包，Capacitor 原生壳保留。

来源：`~/workspace/政务服务管理系统/gsms-app`（cnb Government-Service-App），对应提交：
- 074bbad H5 原生 fetch；4dfe658 首屏按需依赖拆分与守卫；4adca9d fetch 等待响应头超时用例
- 0b76bea / a0bbbed / 205e100 / a89e685 / 7852b8b：首屏 modulepreload、合并碎 chunk、首屏请求数与最小 chunk 守卫、登录样式随 HTML 发起、构建清单移出部署目录、CSS 嵌套警告修复
- 8126bf6：登录页静态首帧（无会话标记且路由为根 / 登录时，HTML 到达即画头图）
- 1ef3caa 中的 D-008（guardPage 最外层 ErrorBoundary、首帧在内容或错误页挂载时撤）、D-009（配色 token 单一来源）、D-010（首屏预算只看 h5-budget.json）

gsms-app 实测：登录页 LCP 1420 → 464 ms，首屏 JS 14 → 4 个请求。
quantum-apps 基线（55b241b，build:h5:test，同条件 150ms RTT / 1.6 Mbps / CPU 4×，5 次中位数）：FCP 1356 ms，LCP 1716 ms，传输 126.7 KB，18 个请求（10 个 JS），首屏 JS gzip -9 131311 / 133258 B，测试 154 通过 / 1 跳过。
