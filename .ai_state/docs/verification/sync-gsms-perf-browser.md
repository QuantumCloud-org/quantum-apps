# sync-gsms-perf 浏览器实测（2026-12-14）

- AC5（sync-gsms-perf）：通过。
  - 性能：`build:h5:test` 产物，本地静态服务（brotli），headless Chromium 390×844，150ms RTT / 1.6 Mbps / CPU 4×，5 次中位数：FCP 440 ms、LCP 440 ms（基线 1716，目标 ≤ 800）、登录表单可用 918 ms、传输 92.4 KB（基线 126.7）、5 个请求 / 2 个 JS（基线 18 / 10）。LCP 元素是静态首帧标题 `DIV.title «Quantum（测试）»`（424 ms）。拦截 JS 后单独截首帧，只有 quantum 登录页的大标题，与 React 版一致。
  - 登录：gsms-backend jar（与 quantum-backend 同源，连 100.91.100.13:15432/gsms，验证码关闭）+ `dev:h5`。admin/123456 登录后进入 `/pages/home/index`，接口 captcha / crypto server-key / handshake / auth login 都返回 200，接管后 `#login-static-shell` / `#login-static-template` 为 0，pageerror 0。第一次因新 dev server 预热超时，第二次通过。
- 环境注意（已有问题，与本刀无关）：quantum-apps 的 `.env.development` 把 API 地址写成 `http://localhost:8080`，浏览器从 127.0.0.1:10086 访问会被 CORS 拦下（验证码加载失败）。本次实测临时用 `TARO_APP_API_BASE_URL=/api H5_DEV_PROXY_TARGET=http://127.0.0.1:8080` 走 dev 代理，没有改文件。
