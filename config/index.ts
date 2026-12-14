/**
 * Taro 构建配置（Taro 固定读取 config/index.ts）。
 * - 配置值：项目根 .env（公用）+ .env.<mode>（按环境覆盖），Taro 按 --mode 自动加载；命令行同名变量优先，供 CI 覆盖
 * - 变量说明见 README.md「环境配置」；运行期配置的类型见 types/global.d.ts 的 AppEnv
 * - 目前只输出 H5（dist/h5，同时作为 Capacitor App 的 webDir）；小程序端需要时再加平台插件
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { defineConfig, type UserConfigExport } from '@tarojs/cli'
import type { IProjectConfig } from '@tarojs/taro/types/compile'
import tailwindcss from '@tailwindcss/postcss'
import type { Plugin as PostCssPlugin } from 'postcss'
import type { GetModuleInfo, OutputBundle, OutputChunk } from 'rollup'
import type { Plugin } from 'vite'
import { compression } from 'vite-plugin-compression2'
import { z } from 'zod'
import { PAGES } from '../src/config/routes'
import { startupJsBudget } from './h5-budget.json'
import { H5_CHUNK_MANIFEST, startupFiles, startupScripts } from './h5-startup.mjs'

const APP_MODES = ['development', 'test', 'production'] as const

/** 小于该体积的静态资源不做预压缩 */
const COMPRESS_THRESHOLD_BYTES = 1024
const CSS_MODULES = { enable: true, config: { namingPattern: 'module', generateScopedName: '[local]-[hash:base64:5]' } }
const STARTUP_CSS_BUDGET = 8_834
const STARTUP_EXCLUDED_PACKAGES = new Set(['zod', 'whatwg-fetch', 'abortcontroller-polyfill', 'jsonp-retry'])

const PROJECT_NAME: string = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')).name

function isHttpBaseUrl(value: string): boolean {
  if (!/^https?:\/\//.test(value) || /[\s?#\\]/.test(value)) return false
  try {
    const url = new URL(value)
    return !url.username && !url.password
  } catch {
    return false
  }
}

const relativeBaseUrl = /^\/(?:[A-Za-z0-9_.~-]+\/)*[A-Za-z0-9_.~-]+$/
const isRelativeBaseUrl = (value: string) =>
  relativeBaseUrl.test(value) && !value.split('/').some((segment) => segment === '.' || segment === '..')

/** TARO_APP_* 会被 Taro 注入前端产物（运行期可见，禁止放密钥）；其余变量只在构建期使用 */
const envSchema = z
  .object({
    TARO_APP_NAME: z.string().min(1),
    TARO_APP_API_BASE_URL: z
      .string()
      .refine(
        (url) => !url.endsWith('/') && (isRelativeBaseUrl(url) || isHttpBaseUrl(url)),
        '必须为 HTTP(S) 地址或同源路径，且不能以 / 结尾'
      ),
    TARO_APP_API_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000),
    TARO_APP_E2E_SERVER_KEY: z.string().optional(),
    H5_PUBLIC_PATH: z.string().regex(/^\/(.+\/)?$/, '必须以 / 开头并以 / 结尾，如 / 或 /h5/'),
    H5_DEV_PORT: z.coerce.number().int().min(1024).max(65535).optional(),
    // 开发服务器默认只监听本机：Taro 锁定的 Vite 4 / esbuild 开发服务器有已知漏洞，不对局域网暴露
    H5_DEV_HOST: z.enum(['127.0.0.1', '0.0.0.0']).default('127.0.0.1'),
    H5_DEV_PROXY_TARGET: z.string().refine(isHttpBaseUrl, '必须为 HTTP(S) 地址').default('http://localhost:8080')
  })
  .transform((e) => ({
    appEnv: {
      app: { name: e.TARO_APP_NAME },
      api: {
        baseUrl: e.TARO_APP_API_BASE_URL,
        timeoutMs: e.TARO_APP_API_TIMEOUT_MS,
        e2eServerKeySpki: e.TARO_APP_E2E_SERVER_KEY || null
      }
    },
    build: {
      publicPath: e.H5_PUBLIC_PATH,
      devPort: e.H5_DEV_PORT,
      devHost: e.H5_DEV_HOST,
      proxyTarget: e.H5_DEV_PROXY_TARGET
    }
  }))

type BuildEnv = z.output<typeof envSchema>['build']

/**
 * Taro 只把 TARO_APP_* 从 .env 载入 process.env；这里补全加载全部变量。
 * loadEnvFile 不覆盖已有值，所以按优先级从高到低加载：命令行 > .env.<mode>.local > .env.<mode> > .env.local > .env
 */
function loadEnvFiles(mode: string): void {
  const root = path.resolve(__dirname, '..')
  for (const file of [`.env.${mode}.local`, `.env.${mode}`, '.env.local', '.env']) {
    const full = path.join(root, file)
    if (fs.existsSync(full)) process.loadEnvFile(full)
  }
}

function buildModeIssues(mode: string, api: Omit<AppEnv, 'mode'>['api']): string[] {
  const issues: string[] = []
  if (mode !== 'development' && api.baseUrl.startsWith('/')) {
    issues.push(
      'TARO_APP_API_BASE_URL: test / production 必须使用绝对地址，相对地址在 Capacitor App 内会解析到 capacitor://localhost'
    )
  } else if (mode === 'production' && !api.baseUrl.startsWith('https://')) {
    issues.push('TARO_APP_API_BASE_URL: 生产环境必须使用 https')
  }
  if (mode === 'production' && !api.e2eServerKeySpki) {
    issues.push('TARO_APP_E2E_SERVER_KEY: 生产环境必须内置后端签名公钥')
  }
  return issues
}

function loadEnv(mode: string): { appEnv: AppEnv; build: BuildEnv } {
  if (!(APP_MODES as readonly string[]).includes(mode)) {
    throw new Error(`未知构建模式 "${mode}"，只支持：${APP_MODES.join(' / ')}`)
  }
  loadEnvFiles(mode)
  const parsed = envSchema.safeParse(process.env)
  const issues = parsed.success
    ? buildModeIssues(mode, parsed.data.appEnv.api)
    : parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
  if (!parsed.success || issues.length > 0) {
    throw new Error(`.env / .env.${mode} 配置不合法：\n${issues.map((i) => `  - ${i}`).join('\n')}`)
  }
  return { appEnv: { mode: mode as AppEnv['mode'], ...parsed.data.appEnv }, build: parsed.data.build }
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)

/** H5 模板不支持变量（Taro 只替换 script 占位），用 Vite 钩子写入 <title> */
const htmlTitle = (title: string): Plugin => ({
  name: 'quantum:html-title',
  transformIndexHtml: (html) => html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`)
})

function h5Config(build: BuildEnv, mode: AppEnv['mode']): IProjectConfig<'vite'>['h5'] {
  return {
    publicPath: build.publicPath,
    staticDirectory: 'static',
    useHtmlComponents: true,
    // hash 路由：Capacitor WebView 内刷新/深链不依赖服务端回退
    router: { mode: 'hash' },
    devServer: {
      host: build.devHost,
      ...(build.devPort ? { port: build.devPort } : {}),
      ...(mode === 'development'
        ? {
            proxy: {
              '^/api(?:/|\\?|$)': {
                target: build.proxyTarget,
                // 保留浏览器侧 Host，让后端把同源 POST 的 Origin 也识别为同源。
                changeOrigin: false,
                rewrite: (url: string) => url.replace(/^\/api(?=\/|\?|$)/, '') || '/'
              }
            }
          }
        : {})
    },
    miniCssExtractPluginOption: {
      ignoreOrder: true,
      filename: 'css/[name].[hash].css',
      chunkFilename: 'css/[name].[chunkhash].css'
    },
    postcss: {
      autoprefixer: { enable: true, config: {} },
      cssModules: CSS_MODULES,
      pxtransform: { enable: false, config: {} }
    }
  }
}

// https://docs.taro.zone/docs/config
/** 内联 <script>（无 src）的内容，用于计算 CSP 哈希 */
const INLINE_SCRIPT = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g

/**
 * 构建产物的 CSP（meta 形式，H5 与 App WebView 共用）：
 * - connect-src 只放行本站与 .env 里的 API 源
 * - 内联脚本逐个按 sha256 放行，不允许 unsafe-inline / unsafe-eval 脚本
 * - style-src 保留 unsafe-inline：Taro 运行时会写行内样式
 * 开发服务器不加（HMR 需要内联脚本）。order: 'post' 保证拿到的是最终 HTML
 */
const contentSecurityPolicy = (apiBaseUrl: string): Plugin => ({
  name: 'quantum:csp',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html) {
      const hashes = [...html.matchAll(INLINE_SCRIPT)]
        .map((m) => m[1])
        .filter((code) => code.trim() !== '')
        .map((code) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`)
      const connect = apiBaseUrl.startsWith('/')
        ? "connect-src 'self'"
        : `connect-src 'self' ${new URL(apiBaseUrl).origin}`
      const policy = [
        "default-src 'self'",
        `script-src 'self' ${hashes.join(' ')}`.trim(),
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https:",
        connect,
        "font-src 'self' data:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'"
      ].join('; ')
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`)
    }
  }
})

type PackageManifest = {
  name: string
  capacitor?: unknown
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

function installedPackage(name: string, from: NodeRequire) {
  const file = from.resolve
    .paths(name)
    ?.map((dir) => path.join(dir, name, 'package.json'))
    .find(fs.existsSync)
  if (file)
    return { file: fs.realpathSync(file), manifest: JSON.parse(fs.readFileSync(file, 'utf8')) as PackageManifest }
}

function capacitorPackages() {
  const project = path.resolve(__dirname, '../package.json')
  const { dependencies } = JSON.parse(fs.readFileSync(project, 'utf8')) as PackageManifest
  const resolveProject = createRequire(project)
  const packages = Object.keys(dependencies ?? {}).flatMap((name) => {
    const entry = installedPackage(name, resolveProject)
    return entry?.manifest.capacitor ? [{ ...entry, plugin: name }] : []
  })
  const owners = new Map<string, string>()
  const visited = new Set<string>()
  for (const { file, manifest, plugin } of packages) {
    // The bridge is shared by the app and the plugins.
    if (manifest.name === '@capacitor/core' || visited.has(file)) continue
    visited.add(file)
    owners.set(manifest.name, plugin)
    const from = createRequire(file)
    for (const name of Object.keys({
      ...manifest.dependencies,
      ...manifest.optionalDependencies,
      ...manifest.peerDependencies
    })) {
      const entry = installedPackage(name, from)
      if (entry) packages.push({ ...entry, plugin })
    }
  }
  return owners
}

type StartupChunk = {
  imports: readonly string[]
  pages: readonly string[]
  pluginPackages: readonly string[]
  deferredPackages: readonly string[]
}

export function h5StartupViolations(
  entries: readonly string[],
  chunks: Record<string, StartupChunk>,
  assets: readonly string[]
): string[] {
  const failures: string[] = []
  for (const file of startupFiles(entries, chunks)) {
    const { pluginPackages, deferredPackages } = chunks[file]
    if (pluginPackages.length) failures.push(`${file}: 首屏包含 Capacitor 插件：${pluginPackages.join(', ')}`)
    if (deferredPackages.length) failures.push(`${file}: 首屏包含按需依赖：${deferredPackages.join(', ')}`)
    for (const page of chunks[file].pages) {
      if (page !== PAGES.home.path && page !== PAGES.login.path) failures.push(`${file}: 首屏包含非入口页面 ${page}`)
    }
  }
  for (const asset of assets) {
    if (/\.(?:woff2?|ttf|otf|eot)(?:\.(?:gz|br))?$/i.test(asset)) failures.push(`${asset}: H5 产物禁止 Web 字体`)
  }
  return failures
}

function taroComponentChunk(id: string): string | undefined {
  const control = /\/@tarojs\/components-react\/dist\/components\/(input|switch|image|scroll-view)\//.exec(id)?.[1]
  if (control) return control === 'scroll-view' ? 'taro-scroll-view' : 'startup'
}

const taroStyles: PostCssPlugin = {
  postcssPlugin: 'quantum:taro-styles',
  Rule(rule) {
    if (rule.selector === 'button&' && rule.source?.input.file?.endsWith('/swiper/swiper-bundle.css')) {
      rule.selector = '&:is(button)'
    }
  },
  AtRule: {
    'font-face'(rule) {
      if (rule.source?.input.file?.endsWith('/@tarojs/components/dist/taro-components/taro-components.css'))
        rule.remove()
    }
  }
}

function staticModules(entries: Iterable<string>, getInfo: GetModuleInfo) {
  const idsInGraph = new Set(entries)
  for (const id of idsInGraph) {
    for (const dependency of getInfo(id)?.importedIds ?? []) idsInGraph.add(dependency)
  }
  return idsInGraph
}

function measureStartup(files: Set<string>, scripts: OutputChunk[], bundle: OutputBundle) {
  const css = new Set<string>()
  let jsBytes = 0
  for (const script of scripts) {
    if (!files.has(script.fileName)) continue
    jsBytes += gzipSync(script.code, { level: 9 }).length
    const { viteMetadata } = script as OutputChunk & { viteMetadata?: { importedCss: Set<string> } }
    for (const file of viteMetadata?.importedCss ?? []) css.add(file)
  }
  let cssBytes = 0
  for (const file of css) {
    const asset = bundle[file]
    if (asset?.type === 'asset') cssBytes += gzipSync(asset.source, { level: 9 }).length
  }
  return { jsBytes, cssBytes, css: [...css] }
}

function assetViolations(bundle: OutputBundle): string[] {
  return Object.values(bundle).flatMap((file) => {
    if (file.type === 'asset' && file.fileName.endsWith('.css') && /@font-face\b/i.test(String(file.source))) {
      return [`${file.fileName}: H5 样式禁止 Web 字体声明`]
    }
    return []
  })
}

function h5Chunks(publicPath: string): Plugin {
  const owners = capacitorPackages()
  const packageName = (id: string) => /^((?:@[^/]+\/)?[^/]+)\//.exec(id.split('/node_modules/').pop() ?? '')?.[1]
  const source = path.resolve(__dirname, '../src')
  const pagePaths = Object.values(PAGES).map(({ path: page }) => page)
  const homeEntry = path.join(source, `${PAGES.home.path}.tsx`)
  const loginEntry = path.join(source, `${PAGES.login.path}.tsx`)
  const pageModule = (id: string) =>
    pagePaths.find((page) => id.startsWith(path.join(source, path.dirname(page)) + path.sep))

  let manifest: string
  return {
    name: 'quantum:h5-chunks',
    apply: 'build',
    outputOptions(options) {
      let startup: Set<string> | undefined
      options.manualChunks = (id, { getModuleInfo, getModuleIds }) => {
        const plugin = owners.get(packageName(id) ?? '')
        if (plugin) return getModuleInfo(id)?.isIncluded ? `capacitor-${plugin.split('/').pop()}` : undefined
        const component = taroComponentChunk(id)
        if (component) return component
        if (id === homeEntry) return 'startup'
        if (pageModule(id)) return
        startup ??= staticModules(
          [homeEntry, loginEntry, ...[...getModuleIds()].filter((file) => getModuleInfo(file)?.isEntry)],
          getModuleInfo
        )
        if (startup.has(id)) return 'startup'
      }
      return options
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const scripts = Object.values(bundle).filter((file) => file.type === 'chunk')
        const pages = [homeEntry, loginEntry].map((entry) => {
          const page =
            scripts.find(({ facadeModuleId }) => facadeModuleId === entry) ??
            scripts.find(({ modules }) => modules[entry]?.renderedLength)
          if (!page) this.error(`构建产物缺少页面入口 ${entry}`)
          return page.fileName
        })
        const chunks: Record<string, StartupChunk> = Object.fromEntries(
          scripts.map((chunk) => {
            const modules = Object.entries(chunk.modules)
              .filter(([, module]) => module.renderedLength)
              .map(([id]) => id)
            const packages = new Set(modules.map((id) => packageName(id) ?? ''))
            return [
              chunk.fileName,
              {
                imports: chunk.imports.filter((id) => id in bundle),
                pluginPackages: [...new Set([...packages].flatMap((name) => owners.get(name) ?? []))],
                deferredPackages: [...packages].filter((name) => STARTUP_EXCLUDED_PACKAGES.has(name)),
                pages: [...new Set(modules.flatMap((id) => pageModule(id) ?? []))]
              }
            ]
          })
        )
        const entries = scripts.filter(({ isEntry }) => isEntry).map(({ fileName }) => fileName)
        const startupEntries = [...entries, ...pages]
        const startup = startupFiles(startupEntries, chunks)
        const failures = h5StartupViolations(startupEntries, chunks, Object.keys(bundle)).concat(
          assetViolations(bundle)
        )
        const { jsBytes, cssBytes, css } = measureStartup(startup, scripts, bundle)
        if (jsBytes > startupJsBudget) failures.push(`首屏 JS gzip -9 ${jsBytes} B > ${startupJsBudget} B`)
        if (cssBytes > STARTUP_CSS_BUDGET) failures.push(`首屏 CSS gzip -9 ${cssBytes} B > ${STARTUP_CSS_BUDGET} B`)
        if (failures.length) this.error(failures.join('\n'))
        this.info(`首屏 JS gzip -9 ${jsBytes} B，CSS gzip -9 ${cssBytes} B（${css.join(', ')}）`)

        const index = bundle['index.html']
        if (index?.type !== 'asset') this.error('构建产物缺少 index.html')
        const html = String(index.source)
        const tags = startupScripts(html, publicPath)
        const preloads = [...startup]
          .filter((file) => !tags.entries.has(file) && !tags.preloads.has(file))
          .map((file) => `    <link rel="modulepreload" crossorigin href="${escapeHtml(publicPath + file)}">`)
        for (const file of css) {
          const href = escapeHtml(publicPath + file)
          if (!html.includes(`rel="stylesheet" href="${href}"`)) {
            preloads.push(`    <link rel="preload" as="style" href="${href}">`)
          }
        }
        index.source = html.replace(/^[ \t]*<\/head>/m, `${preloads.join('\n')}\n  </head>`)
        manifest = JSON.stringify({ entries, pages, chunks })
      }
    },
    writeBundle({ dir }) {
      if (!dir) this.error('H5 构建缺少输出目录')
      fs.writeFileSync(path.join(dir, '..', H5_CHUNK_MANIFEST), manifest)
    }
  }
}

export default defineConfig<'vite'>(async (_merge, { mode }) => {
  const { appEnv, build } = loadEnv(mode)
  const isProd = process.env.NODE_ENV === 'production'
  const vitePlugins: Plugin[] = [
    // H5 relies on WebCrypto, so the bundle can keep native async/await.
    { name: 'quantum:h5-target', config: () => ({ build: { target: 'es2017' } }) },
    // Taro 的 postcss 选项按包名 resolve，解析不到只声明 exports 的 @tailwindcss/postcss，改由 Vite 合并注入。
    { name: 'quantum:tailwind', config: () => ({ css: { postcss: { plugins: [tailwindcss(), taroStyles] } } }) },
    htmlTitle(appEnv.app.name),
    contentSecurityPolicy(appEnv.api.baseUrl),
    h5Chunks(build.publicPath)
  ]
  // H5 / App 产物预生成 .gz 与 .br，由 nginx gzip_static / brotli_static 直接返回
  if (isProd)
    vitePlugins.push(compression({ algorithms: ['gzip', 'brotliCompress'], threshold: COMPRESS_THRESHOLD_BYTES }))

  const config: UserConfigExport<'vite'> = {
    projectName: PROJECT_NAME,
    designWidth: 750,
    deviceRatio: { 640: 2.34 / 2, 750: 1, 375: 2, 828: 1.81 / 2 },
    sourceRoot: 'src',
    outputRoot: `dist/${process.env.TARO_ENV}`,
    alias: { '@': path.resolve(__dirname, '..', 'src') },
    plugins: ['@tarojs/plugin-generator'],
    defineConstants: { __APP_ENV__: JSON.stringify(appEnv) },
    copy: { patterns: [], options: {} },
    framework: 'react',
    compiler: { type: 'vite', vitePlugins },
    // 生产压缩：去掉 console.log/info/debug，保留 warn/error 便于线上排障
    terser: {
      enable: isProd,
      config: {
        compress: { pure_funcs: ['console.log', 'console.info', 'console.debug'], passes: 2, collapse_vars: true },
        output: { comments: false }
      }
    },
    csso: { enable: isProd, config: {} },
    mini: { postcss: { pxtransform: { enable: true, config: {} }, cssModules: CSS_MODULES } },
    h5: h5Config(build, appEnv.mode)
  }
  return config
})
