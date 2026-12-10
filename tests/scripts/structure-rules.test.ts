import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import stylelint from 'stylelint'

test('only the four page files and component CSS modules are allowed', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'quantum-structure-'))
  t.after(() => rmSync(cwd, { force: true, recursive: true }))
  for (const dir of ['src/pages/demo', 'src/components/demo', 'src/config'])
    mkdirSync(path.join(cwd, dir), { recursive: true })
  for (const file of ['index.tsx', 'index.config.ts', 'index.module.scss', 'use-demo.ts', 'extra.ts']) {
    writeFileSync(path.join(cwd, 'src/pages/demo', file), '')
  }
  writeFileSync(path.join(cwd, 'src/config/routes.ts'), "'pages/demo/index'")
  writeFileSync(path.join(cwd, 'src/components/demo/index.scss'), '')
  const result = spawnSync(process.execPath, [path.resolve('scripts/check-structure.mjs')], { cwd, encoding: 'utf8' })
  assert.equal(result.status, 1, result.stderr)
  assert.match(result.stderr, /pages\/demo\/extra\.ts: .*页面/)
  assert.match(result.stderr, /components\/demo\/index\.scss: .*module\.scss/)
})

const lintCases = [
  ['src/pages/home/index.tsx', 'const item = <div />', '只使用 Taro'],
  ['src/components/error-boundary/index.tsx', 'const item = <span />', '只使用 Taro'],
  ['src/pages/home/index.tsx', "import { createAuth } from '@/services/auth'", '页面视图'],
  ['src/pages/home/index.tsx', "import { http as client } from '@/platform'", '页面视图'],
  ['src/pages/home/index.tsx', "import { auth } from '@/platform'", '页面视图'],
  ['src/pages/home/index.tsx', "import * as platform from '../../platform'", '页面视图'],
  ['src/components/ui/button/index.tsx', "import { device } from '@/platform'", '基础组件'],
  ['src/components/ui/button/index.tsx', "import { Page } from '../../business'", '基础组件'],
  ['src/pages/home/index.tsx', 'const item = <View className={color} />', '页面布局'],
  ['src/components/ui/button/styles.ts', "export const styles = 'bg-[#fff]'", '任意值'],
  ['src/pages/home/index.tsx', 'const item = <View className="flex bg-primary" />', '页面布局'],
  [
    'src/pages/home/index.tsx',
    "import { View } from '@tarojs/components'\n\nexport const item = <View className='grid gap-4 p-4' />",
    undefined
  ]
] as const

for (const [filePath, code, expected] of lintCases) {
  test(`ESLint ${expected ?? '允许页面布局'} · ${code}`, async () => {
    const result = spawnSync(
      process.execPath,
      ['node_modules/eslint/bin/eslint.js', '--stdin', '--stdin-filename', filePath],
      { input: code, encoding: 'utf8' }
    )
    if (expected) {
      assert.equal(result.status, 1, result.stderr)
      assert.ok(result.stdout.includes(expected), result.stdout)
    } else assert.equal(result.status, 0, result.stdout + result.stderr)
  })
}

test('stylelint rejects literal colors in modules and allows theme tokens', async () => {
  for (const color of ['#fff', 'red', 'rgb(10 10 10)', 'oklch(50% 0 0)']) {
    const result = await stylelint.lint({
      code: `.color { color: ${color}; }`,
      codeFilename: 'src/pages/home/index.module.scss'
    })
    assert.equal(result.errored, true, color)
  }
  const result = await stylelint.lint({
    code: '.color { color: var(--foreground); }',
    codeFilename: 'src/pages/home/index.module.scss'
  })
  assert.equal(result.errored, false, JSON.stringify(result.results.flatMap(({ warnings }) => warnings)))
})
