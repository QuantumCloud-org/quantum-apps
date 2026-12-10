# 前端开发规范（quantum-apps）

所有规则由机器检查。`npm run verify` 不通过的代码不能提交，pre-commit 钩子会强制执行。

| 规则类型 | 由谁检查 |
|---|---|
| 目录依赖方向、代码规则 | `.eslintrc.cjs`（依赖方向只在 `DEPS` 里定义） |
| 目录白名单、命名、页面登记 | `scripts/check-structure.mjs` |
| 纯 TS 边界（不能用平台 API） | `tsconfig.pure.json` |

改规范时，上面三处和本文档要在同一个提交里一起改。

## 1. 项目根目录

| 路径 | 用途 | 提交 |
|---|---|---|
| `src/` | 应用源码，见 §2 | ✅ |
| `config/index.ts` | Taro 构建配置。Taro 固定读取这个文件，所以 `config/` 里只放它一个 | ✅ |
| `.env` | 所有环境共用的配置 | ✅ 不放密钥 |
| `.env.development` / `.env.test` / `.env.production` | 按环境覆盖 `.env` 里的同名变量 | ✅ 不放密钥 |
| `*.local` | 本机覆盖 | ❌ |
| `types/global.d.ts` | 全局类型：环境变量、`AppEnv`、`__APP_ENV__`、资源模块 | ✅ |
| `native/android`、`native/ios` | Capacitor 原生工程**源码**（权限、图标、签名配置） | ✅ |
| `dist/h5`、`dist/android`、`dist/ios` | 构建产出物 | ❌ |
| `scripts/` | 工程脚本 | ✅ |

## 2. src 目录

```
src/
├── app.ts / app.config.ts / app.scss / index.html   入口（根目录只允许这 4 个）
├── config/      env.ts（运行期配置）、routes.ts（页面路径和标题）
├── services/    业务逻辑和接口协议：登录、权限、加密、请求客户端、ports.ts   [纯 TS]
├── utils/       通用工具：Result、日期、JSON、store                          [纯 TS]
├── platform/    用 Taro / Capacitor 实现 ports；index.ts 组装出全局实例
├── hooks/       React hooks
├── components/  跨页面复用的组件（需要时再建）
├── pages/       页面，一个页面一个目录
├── styles/      设计 token 和主题
└── assets/      静态资源（需要时再建）
```

原则：
- 按「这是什么」放目录，不按业务域再分子目录。
- 一个功能先写在一个文件里，超过 300 行再拆。不要为了看起来整齐而拆文件。

### 2.1 依赖方向（✅ = 允许 import；目录内部可以互相引用）

| 本目录 ↓ / 依赖 → | utils | services | config | platform | hooks | components | styles/assets |
|---|---|---|---|---|---|---|---|
| utils | | | | | | | |
| services | ✅ | | | | | | |
| config | | | | | | | |
| platform | ✅ | ✅ | ✅ | | | | |
| hooks | ✅ | ✅ | ✅ | ✅ | | | |
| components | ✅ | ✅ | ✅ | ✅ | ✅ | | ✅ |
| pages | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

另外还有这些限制：
- **platform** 只能通过 `'@/platform'` 引用，不能深引用 `@/platform/http` 这类内部文件。
- **页面之间**不能互相引用。共享代码放 components、hooks 或 services。
- **services 和 utils** 是纯 TS：
  - 不能用 `window`、`setTimeout`、`fetch`、`process`、`console`，`tsconfig.pure.json` 会报错；
  - npm 包只允许 `dayjs`、`zod`、`@noble/*`，ESLint 会报错；
  - 需要平台能力（网络、存储、随机数、设备）时，在 `services/ports.ts` 里声明接口，由 `platform` 实现后注入。
- 不能有循环依赖。

### 2.2 import 写法
- 跨目录引用用 `@/` 别名；同一目录内部用相对路径。
- 禁止写三级及以上的相对路径（`../../../`）。
- 只用作类型的引用写 `import type`。

## 3. 命名

| 对象 | 规则 |
|---|---|
| 目录、文件 | kebab-case，例如 `change-password/`、`use-vm.ts` |
| 文件后缀 | 只允许 `.config.ts`（页面配置）、`.test.ts`（测试）、`.h5.ts` / `.weapp.ts`（端差异实现） |
| 组件 | 文件 `<name>/index.tsx`，导出函数名用 PascalCase |
| hooks | 文件 `use-xxx.ts`，导出名 `useXxx` |
| 页面组件 | `XxxPage` |
| CSS 类名 | BEM，块名和页面目录同名，例如 `.home__title` |

## 4. 配置
- 环境配置只写在 `.env*` 里。变量清单和校验规则在 `config/index.ts`，不合法时构建直接失败。
- 运行期代码只通过 `@/config/env` 读配置，不能直接读 `process.env`。只有 `*.config.ts` 这类构建期文件例外。
- 页面路径和标题只在 `src/config/routes.ts` 里定义：
  - 页面的 `index.config.ts` 从这里取标题；
  - 导航用 `PAGES.xxx.url`；
  - 新页面不登记，目录检查会失败。
- 端差异用文件后缀实现，不在代码里判断 `TARO_ENV`。

## 5. 代码规则（ESLint 强制）

| 规则 | 限制 |
|---|---|
| `any`、非空断言 `!` | 禁止 |
| 函数长度 | `.ts` 不超过 50 行，`.tsx` 不超过 100 行（platform 和测试除外） |
| 文件长度 | 不超过 300 行 |
| 嵌套深度 | 不超过 3 层 |
| 参数个数 | 不超过 4 个 |
| 圈复杂度 | 不超过 10 |
| console | 只允许 `warn` 和 `error`；生产构建会去掉 log、info、debug |

- 可预期的失败用 `Result` 返回，不抛异常。
- 外部数据在信任边界用 zod 校验，入口是 `utils/json.ts` 的 `decode`。
- 给用户看的错误文案里不能有堆栈或内部细节。

## 6. 测试和提交
- services、utils 的行为改动要附带测试，测试文件和被测文件放在一起（`xxx.test.ts`），用 `node:test` 运行。
- **pre-commit 钩子**：对改动的文件跑 eslint --fix、stylelint --fix、prettier，然后跑类型检查。
- **commit-msg 钩子**：提交信息必须符合 Conventional Commits，例如 `feat(auth): 登录接入验证码`。
- 合并前必须通过 `npm run verify`。

## 7. 版本限制
- Taro 4.3.3 要求 React 18、Vite 4、ESLint 8，不要升级这三个。
- 端：目前只输出 H5，同一份产物同时给 Capacitor App 用。要加小程序端时，安装对应的 `@tarojs/plugin-platform-*`，再加构建脚本。
