#!/usr/bin/env node
/**
 * 目录与命名规范检查（ESLint 管不到的部分）。规范全文：.ai_state/architecture/conventions.md
 * 违规时列出全部问题并以退出码 1 结束。
 */
import fs from 'node:fs'
import path from 'node:path'

const SRC = path.resolve('src')
const TESTS = path.resolve('tests')
const ROUTES_FILE = path.join(SRC, 'config/routes.ts')

const ROOT_FILES = new Set(['app.tsx', 'app.config.ts', 'app.css', 'app.scss', 'index.html'])
const DIRS = new Set(['assets', 'components', 'config', 'hooks', 'pages', 'platform', 'services', 'styles', 'utils'])
const PAGE_REQUIRED = ['index.tsx', 'index.config.ts', 'index.module.scss']
const TEST_DIRS = new Set([...DIRS, 'scripts'])

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/
const CODE_FILE = /^[a-z0-9]+(-[a-z0-9]+)*(?:(?:\.(?:config|weapp|h5|harmony|d))?\.tsx?|(?:\.module)?\.scss)$/
const TEST_FILE = /^[a-z0-9]+(-[a-z0-9]+)*\.test\.tsx?$/
const ASSET_FILE = /^[a-z0-9]+(-[a-z0-9]+)*\.(png|jpe?g|svg|gif|webp)$/

const problems = []
const report = (p, msg) => problems.push(`${path.relative(process.cwd(), p)}: ${msg}`)
const entries = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : [])
const ignored = (name) => name === '.DS_Store'

const sourceFiles = fs.readdirSync(SRC, { recursive: true, withFileTypes: true }).filter((file) => file.isFile())
const componentRoot = path.join(SRC, 'components')
let sourceLines = 0
let commentLines = 0
for (const file of sourceFiles) {
  if (!/\.(ts|tsx|s?css)$/.test(file.name)) continue
  const source = fs.readFileSync(path.join(file.parentPath, file.name), 'utf8')
  if (!source) continue
  const lines = source.replace(/\r?\n$/, '').split(/\r?\n/)
  sourceLines += lines.length
  commentLines += lines.filter((line) => /^\s*(?:\/\/|\/\*|\*)/.test(line)).length
}
const sourceBudget = 3450
const budget = `源码 ${sourceLines} / ${sourceBudget} 行，注释 ${commentLines} / 100 行`
if (sourceLines > sourceBudget || commentLines > 100) report(SRC, budget)

function checkNames(dir, filePattern, msg) {
  for (const e of entries(dir)) {
    if (ignored(e.name)) continue
    const full = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (!KEBAB.test(e.name)) report(full, '目录名必须是 kebab-case')
      checkNames(full, filePattern, msg)
    } else if (!filePattern.test(e.name)) {
      report(full, msg)
    }
  }
}

for (const e of entries(SRC)) {
  if (ignored(e.name)) continue
  const full = path.join(SRC, e.name)
  if (e.isFile() && !ROOT_FILES.has(e.name)) report(full, `src 根目录只允许 ${[...ROOT_FILES].join(', ')}`)
  if (e.isDirectory() && !DIRS.has(e.name)) report(full, `src 下只允许这些目录：${[...DIRS].join(', ')}`)
  if (e.isDirectory() && DIRS.has(e.name)) {
    const isAssets = e.name === 'assets'
    checkNames(
      full,
      isAssets ? ASSET_FILE : CODE_FILE,
      isAssets
        ? '资源文件名必须是 kebab-case 的图片'
        : '文件名必须是 kebab-case，配置、声明、平台后缀用于 TS，样式模块使用 .module.scss；测试放 tests/'
    )
  }
}

// 工程门禁在 tests/scripts，其余测试按 src 目录归类。
for (const e of entries(TESTS)) {
  if (ignored(e.name)) continue
  const full = path.join(TESTS, e.name)
  if (!e.isDirectory() || !TEST_DIRS.has(e.name)) report(full, `tests 下只允许这些目录：${[...TEST_DIRS].join(', ')}`)
  else checkNames(full, TEST_FILE, '测试文件名必须是 kebab-case 的 xxx.test.ts')
}

const routes = fs.existsSync(ROUTES_FILE) ? fs.readFileSync(ROUTES_FILE, 'utf8') : ''
for (const e of entries(path.join(SRC, 'pages'))) {
  if (ignored(e.name)) continue
  const full = path.join(SRC, 'pages', e.name)
  if (!e.isDirectory()) {
    report(full, '页面必须是 pages/<name>/ 目录')
    continue
  }
  const allowed = new Set([...PAGE_REQUIRED, `use-${e.name}.ts`])
  for (const entry of entries(full)) {
    if (ignored(entry.name)) continue
    if (!entry.isFile() || !allowed.has(entry.name))
      report(path.join(full, entry.name), '页面目录只允许视图、配置、样式模块和同名逻辑')
  }
  for (const req of PAGE_REQUIRED) if (!fs.existsSync(path.join(full, req))) report(full, `页面缺少 ${req}`)
  if (!routes.includes(`'pages/${e.name}/index'`)) report(full, '页面未在 src/config/routes.ts 登记')
}

for (const file of sourceFiles) {
  const component = file.parentPath === componentRoot || file.parentPath.startsWith(componentRoot + path.sep)
  if (component && file.name.endsWith('.scss') && !file.name.endsWith('.module.scss')) {
    report(path.join(file.parentPath, file.name), '组件样式必须使用 .module.scss')
  }
}

if (problems.length > 0) {
  console.error(`目录规范检查失败（${problems.length} 处）：\n${problems.map((p) => `  - ${p}`).join('\n')}`)
  process.exit(1)
}
console.log(`目录规范检查通过（${budget}）`)
