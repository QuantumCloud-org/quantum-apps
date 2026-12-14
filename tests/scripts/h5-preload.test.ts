import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test, { type TestContext } from 'node:test'
import h5Budget from '../../config/h5-budget.json'

const checker = resolve('scripts/check-h5-build.mjs')
const app = '<script type="module" src="/h5/app.js"></script>'
const preload = (file: string) => `<link rel="modulepreload" href="/h5/${file}">`
const policy = `default-src 'self'; script-src 'self'; connect-src 'self' https://api.example.invalid`

function check(t: TestContext, tags: string, sizes: Record<string, number> = {}, deployedManifest?: string) {
  const cwd = mkdtempSync(join(tmpdir(), 'quantum-h5-preload-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const output = join(cwd, 'dist/h5')
  mkdirSync(output, { recursive: true })
  const imports = Object.assign(Object.fromEntries(Object.keys(sizes).map((file) => [file, []])), {
    'app.js': [],
    'login.js': ['shared.js'],
    'shared.js': ['nested.js'],
    'nested.js': []
  })
  const chunks = Object.fromEntries(
    Object.entries(imports).map(([file, dependencies]) => {
      writeFileSync(join(output, file), randomBytes(sizes[file] ?? 1200))
      return [file, { imports: dependencies, pluginPackages: [], deferredPackages: [], pages: [] }]
    })
  )
  writeFileSync(
    join(cwd, 'dist/h5-chunks.json'),
    JSON.stringify({ entries: ['app.js'], pages: ['app.js', 'login.js'], chunks })
  )
  if (deployedManifest) writeFileSync(join(output, deployedManifest), '{}')
  writeFileSync(
    join(output, 'index.html'),
    `<head><meta http-equiv="Content-Security-Policy" content="${policy}">${tags}</head>`
  )
  return spawnSync(process.execPath, [checker, 'test'], {
    cwd,
    env: { ...process.env, H5_PUBLIC_PATH: '/h5/', TARO_APP_API_BASE_URL: 'https://api.example.invalid' },
    encoding: 'utf8'
  })
}

test('AC2 接受入口脚本与同源登录依赖的完整 modulepreload', (t) => {
  const result = check(t, app + ['login.js', 'shared.js', 'nested.js'].map(preload).join(''))
  assert.equal(result.status, 0, result.stderr)
})

test('AC2 拒绝藏在注释里的二级依赖、过期 hash 和普通 preload', (t) => {
  const result = check(
    t,
    `${app}${preload('login.js')}${preload('shared.js')}<!-- ${preload('nested.js')} -->${preload('nested-old.js')}<link rel="preload" as="script" href="/h5/nested.js">`
  )
  assert.equal(result.status, 1, result.stderr)
  assert.match(result.stderr, /index\.html 缺少首屏 JS 请求：nested\.js/)
})

test('AC2 入口只有 modulepreload 时构建检查失败', (t) => {
  const result = check(t, ['app.js', 'login.js', 'shared.js', 'nested.js'].map(preload).join(''))
  assert.equal(result.status, 1, result.stderr)
  assert.match(result.stderr, /index\.html 缺少入口脚本：app\.js/)
})

test('AC2 模板里的标签和带查询参数的 URL 无法满足真实模块请求', (t) => {
  const tags = app + preload('login.js') + preload('shared.js')
  for (const ignored of [`<template>${preload('nested.js')}</template>`, preload('nested.js?v=old')]) {
    const result = check(t, tags + ignored)
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stderr, /index\.html 缺少首屏 JS 请求：nested\.js/)
  }
})

test('AC2 构建检查拒绝随部署的原始或压缩清单', (t) => {
  const tags = app + ['login.js', 'shared.js', 'nested.js'].map(preload).join('')
  for (const file of ['h5-chunks.json', 'h5-chunks.json.br', 'capacitor-chunks.json.gz']) {
    const result = check(t, tags, {}, file)
    assert.equal(result.status, 1, result.stderr)
    assert.ok(result.stderr.includes(`部署目录含构建清单：${file}`))
  }
})

test('AC2 构建检查拒绝第六个请求、gzip 小于 1 KiB 的 chunk', (t) => {
  const loginPreloads = ['login.js', 'shared.js', 'nested.js'].map(preload).join('')
  const tooMany = check(t, app + loginPreloads + preload('extra.js') + preload('another.js'), {
    'extra.js': 1200,
    'another.js': 1200
  })
  assert.equal(tooMany.status, 1, tooMany.stderr)
  assert.match(tooMany.stderr, /首屏 JS 请求 6 > 5/)
  const tiny = check(t, app + loginPreloads, { 'nested.js': 10 })
  assert.equal(tiny.status, 1, tiny.stderr)
  assert.match(tiny.stderr, /nested\.js: 首屏 JS gzip -9 \d+ B < 1024 B/)
})

test('AC4 首屏 JS 预算低于基线，构建检查拒绝超预算', (t) => {
  assert.ok(h5Budget.startupJsBudget < 131_311)
  const loginPreloads = ['login.js', 'shared.js', 'nested.js'].map(preload).join('')
  const tooLarge = check(t, app + loginPreloads, { 'app.js': h5Budget.startupJsBudget })
  assert.equal(tooLarge.status, 1, tooLarge.stderr)
  assert.match(tooLarge.stderr, new RegExp(`首屏 JS gzip -9 \\d+ B > ${h5Budget.startupJsBudget} B`))
})
