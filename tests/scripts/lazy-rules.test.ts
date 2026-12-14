import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import stylelint from 'stylelint'

function eslint(code: string, file: string) {
  return spawnSync(process.execPath, ['node_modules/eslint/bin/eslint.js', '--stdin', '--stdin-filename', file], {
    input: code,
    encoding: 'utf8'
  })
}

test('Capacitor plugins can only be loaded inside a function', () => {
  for (const code of [
    "import { Geolocation } from '@capacitor/geolocation'",
    "export { BarcodeScanner } from '@capacitor/barcode-scanner'",
    "const camera = import('@capacitor/camera')"
  ]) {
    const result = eslint(code, 'src/platform/device-native.ts')
    assert.equal(result.status, 1, result.stderr)
    assert.ok(result.stdout.includes('按需加载'), result.stdout)
  }
  const allowed = eslint(
    "import { Capacitor } from '@capacitor/core';\n\nexport function load() { return import('@capacitor/geolocation') }",
    'src/platform/device-native.ts'
  )
  assert.equal(allowed.status, 0, allowed.stdout + allowed.stderr)
})

test('app.scss cannot import page or component styles', async () => {
  const result = await stylelint.lint({
    code: "@use './pages/home/index.module';",
    codeFilename: 'src/app.scss'
  })
  assert.equal(result.errored, true)
})

test('a component barrel cannot re-export entire component directories', () => {
  const result = eslint("export * from './ui/button'", 'src/components/index.ts')
  assert.equal(result.status, 1, result.stderr)
  assert.ok(result.stdout.includes('汇总导出'), result.stdout)
})

test('H5 build rejects fonts and non-entry pages in the static entry graph', async () => {
  const { h5StartupViolations } = await import('../../config/index')
  const emptyPackages = { pluginPackages: [], deferredPackages: [] }
  const chunks = {
    'app.js': { ...emptyPackages, imports: ['vendor.js'], pages: [] },
    'vendor.js': { ...emptyPackages, imports: [], pages: ['pages/users/index'] },
    'home.js': { ...emptyPackages, imports: [], pages: ['pages/home/index'] }
  }
  assert.deepEqual(h5StartupViolations(['app.js', 'home.js'], chunks, ['home.css']), [
    'vendor.js: 首屏包含非入口页面 pages/users/index'
  ])
  assert.deepEqual(h5StartupViolations(['home.js'], chunks, ['assets/app.woff2']), [
    'assets/app.woff2: H5 产物禁止 Web 字体'
  ])
  assert.deepEqual(h5StartupViolations(['home.js'], chunks, ['home.css']), [])
})

test('AC1 H5 rejects zod and Capacitor plugins in transitive startup chunks', async () => {
  const { h5StartupViolations } = await import('../../config/index')
  const chunks = {
    'app.js': { imports: ['vendor.js'], pages: [], pluginPackages: [], deferredPackages: [] },
    'vendor.js': {
      imports: [],
      pages: [],
      pluginPackages: ['@capacitor/camera'],
      deferredPackages: ['zod']
    }
  }
  assert.deepEqual(h5StartupViolations(['app.js'], chunks, []), [
    'vendor.js: 首屏包含 Capacitor 插件：@capacitor/camera',
    'vendor.js: 首屏包含按需依赖：zod'
  ])
})
