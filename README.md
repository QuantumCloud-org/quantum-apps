# quantum-apps

Quantum 移动端基础框架：基于 Taro 4 + Capacitor 9，用一套 React 代码同时输出 H5、Android App 和 iOS App，并对接 quantum-backend。业务项目复制本仓库后在此基础上开发。

## 快速开始

需要 Node.js 24 或更高版本。打 Android 包需要 Android SDK，打 iOS 包需要 Xcode。

```bash
npm ci
npm run dev:h5          # 开发模式，读取 .env 和 .env.development，地址 http://localhost:10086
npm run verify          # 类型检查、lint、样式、目录规范、格式、测试
npm test -- tests/utils/date.test.ts   # 只跑一个测试文件
```

打 iOS 包时如果提示 `xcodebuild requires Xcode`，说明 xcode-select 指向的是 Command Line Tools：执行 `sudo xcode-select -s /Applications/Xcode.app`，或者在命令前加 `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`。

## 环境配置

所有配置值只写在 `.env*` 文件里：

- **公用值**写在 `.env`，按环境覆盖的值写在 `.env.development`、`.env.test`、`.env.production`。
- **本机覆盖**写在 `*.local`，这类文件不提交。
- **优先级**从高到低：命令行变量 > `.env.<mode>.local` > `.env.<mode>` > `.env.local` > `.env`。
- **校验**：构建时由 `config/index.ts` 和 `capacitor.config.ts` 校验，不合法就直接失败。
- **运行期读取**：业务代码只通过 `@/config/env` 读配置。

| 变量 | 写在 | 说明 |
|---|---|---|
| `TARO_APP_NAME` | `.env`，各环境可覆盖 | 应用名，用于导航栏默认标题、H5 标题和 App 显示名 |
| `TARO_APP_API_BASE_URL` | `.env.<mode>` | 后端 API 根地址，包含反向代理前缀，不能以 `/` 结尾。开发可使用同源路径 `/api`，测试和生产使用绝对地址，生产必须使用 HTTPS |
| `TARO_APP_API_TIMEOUT_MS` | `.env` | 请求超时时间，单位毫秒，范围 1000–60000 |
| `TARO_APP_E2E_SERVER_KEY` | `.env.<mode>` | 后端 E2E 签名公钥（SPKI DER 的 base64）。生产环境必填；非生产环境可以留空，运行时从后端获取 |
| `APP_ID` | `.env` | App 包名，iOS 和 Android 共用，形如 `com.company.app`。上架后不能再改 |
| `H5_PUBLIC_PATH` | `.env` | H5 部署路径，必须以 `/` 开头并以 `/` 结尾，例如 `/` 或 `/h5/` |
| `H5_DEV_PORT` | `.env.development` | 开发服务器端口 |
| `H5_DEV_HOST` | `.env.development` | 开发服务器监听地址，默认 `127.0.0.1`；真机调试时临时改 `0.0.0.0` |
| `H5_DEV_PROXY_TARGET` | `.env.development` | H5 开发代理目标，默认 `http://localhost:8080` |

以 `TARO_APP_` 开头的变量会被打进前端产物，任何人都能看到，**不能放密钥**。其余变量只在构建时使用。

### 鉴权联调

H5 加密通信使用 WebCrypto，需要安全上下文。线上使用 HTTPS，本机可使用 localhost 或 127.0.0.1。H5 开发服务将同源 `/api` 请求转发到 `H5_DEV_PROXY_TARGET`，转发时移除 `/api`。浏览器侧登录、刷新、退出都使用 `/api/auth`，与后端默认 refresh Cookie 的 Path 一致。H5 和原生测试包构建时都使用测试 API 的绝对地址。

`npm test -- tests/services/auth-live.test.ts` 使用已运行的本机后端。启动后端时用 `--security.captcha-required=false`，从 shell 提供 `QUANTUM_LIVE_BASE_URL`、`QUANTUM_LIVE_USERNAME`、`QUANTUM_LIVE_PASSWORD`。缺少任一变量时跳过测试。后端联调覆盖签名握手、验证码、登录、用户信息、Cookie 刷新和退出。

## 常用命令

| 命令 | 作用 | 产物位置 |
|---|---|---|
| `npm run build:h5` / `build:h5:test` | 生产 / 测试环境的 H5 构建 | `dist/h5` |
| `npm run build:android` / `build:android:test` | 构建 H5，同步到原生工程，再打 debug APK | `dist/android` |
| `npm run build:ios` / `build:ios:test` | 构建 H5，同步到原生工程，再打 iOS 模拟器包 | `dist/ios` |
| `npm run build:android:release` | 生产 H5 + 签名的 release AAB / APK，签名见下文 | `dist/android` |
| `npm run build:ios:release` | 生产 H5 + iOS archive，需要 `IOS_TEAM_ID` | `dist/ios/App.xcarchive` |
| `npm run open:android` / `open:ios` | 用 Android Studio / Xcode 打开原生工程 | — |
| `npm run verify` | 全部质量检查。提交前必须通过 | — |

`build:h5*` 构建完会自动执行 `scripts/check-h5-build.mjs`，检查产物的 CSP 和首屏 JS 的 gzip -9 总量（门禁值见 `config/h5-budget.json`）。检查不通过时构建失败。

## 打包发布

签名信息只从环境变量读取（本机 shell 或 CI secret），不写进代码库：

| 变量 | 用于 | 说明 |
|---|---|---|
| `ANDROID_KEYSTORE_FILE` | Android release | keystore 文件的绝对路径。不设置时，release 构建直接失败 |
| `ANDROID_KEYSTORE_PASSWORD` / `ANDROID_KEY_ALIAS` / `ANDROID_KEY_PASSWORD` | Android release | keystore 口令、key 别名和口令 |
| `IOS_TEAM_ID` | iOS archive | Apple 开发者团队 ID |

生产构建还要求 `.env.production` 里填好 https 的 API 地址和 `TARO_APP_E2E_SERVER_KEY`，否则构建会失败。

## 基础能力一览

| 能力 | 位置 | 用法 |
|---|---|---|
| HTTP 请求 | `@/platform` 的 `http` | `http.request({ method, path, schema, query?, body? })`，返回 `Result`；自动解信封、映射错误码、带 X-Trace-Id、GET 网络失败重试一次 |
| 鉴权 | `@/platform` 的 `auth` | 加密登录、静默恢复、退出和修改密码，access token 仅在内存 |
| 权限 | `usePermission` 和 `<Authorized>` | 使用当前用户的角色和权限码控制页面操作 |
| 持久化 | `@/services/storage` + `@/platform` 的 `keyValueStore` | `persisted(keyValueStore, 'key', schema)`，读到坏数据时返回 null 并删除该项 |
| 导航 | `@/platform` 的 `navigation` | `navigation.to('changePassword', { id })`，只能跳到 `routes.ts` 里登记的页面 |
| 反馈 | `@/platform` | `toast`、`showError`、`withLoading`、`confirm` |
| 日志 | `@/platform` 的 `createLogger` | 自动脱敏，生产环境只输出 warn 和 error |
| 设备 / 随机数 | `@/platform` | `device.isNative`、`device.platform`、`newUuid`、`randomBytes` |
| 异步状态 | `@/hooks/use-async` | idle / loading / success / empty / error 五种状态，加载中重复调用会被忽略 |
| 防抖 | `@/hooks/use-debounced-callback` | 组件卸载时自动取消 |
| 渲染兜底 | `@/components/error-boundary` | `app.tsx` 已全局包裹 |
| 工具 | `@/utils/*` | `date` 时间、`json` 解析校验、`format` 金额 / 文件大小、`url` query、`validators` 手机号 / 身份证 / 信用代码、`mask` 脱敏展示、`encoding` base64 / hex / uuid、`redact` 日志脱敏 |

## 目录与规范

| 目录 | 内容 |
|---|---|
| `src/pages/`、`src/config/` | 页面、路由和运行期配置 |
| `src/components/`、`src/hooks/`、`src/styles/` | 基础组件、共享 hooks 和样式 |
| `src/platform/`、`src/services/`、`src/utils/` | 平台能力、业务服务和通用工具 |
| `config/`、`scripts/`、`types/` | 构建配置、工程门禁和类型声明 |
| `tests/` | 单元测试与工程门禁测试 |
| `native/` | Android 和 iOS 原生工程 |
| `dist/` | 本地构建产物 |

- **目录、分层、命名规范**由 `npm run verify` 检查。
- **版本限制**：Taro 4.3.3 要求 React 18、Vite 4、ESLint 8，这三个不要升级。
- **对接后端**：quantum-backend 的认证接口走 quantum-e2e-v1 加密协议，刷新令牌只通过 Cookie 下发。前端适配后端，不改后端。
- **界面**：`src/styles/tokens.scss` 定义系统深浅色与尺寸，`src/styles/auth.scss` 提供大标题、分组表单和操作样式。其余页面可用 `useRequireAuth` 和 `<Authorized>` 接入登录守卫和权限显示。
- **完成标准**：`npm run verify` 通过，并且 `npm run build:h5:test` 能构建成功。
