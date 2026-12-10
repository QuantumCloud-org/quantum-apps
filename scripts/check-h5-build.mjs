#!/usr/bin/env node
/**
 * H5 构建产物门禁（build:h5* 结束后自动执行）：dist/h5/index.html 的 CSP 必须
 * - 存在，且 script-src 不含 unsafe-inline / unsafe-eval
 * - 为每个内联脚本给出正确的 sha256
 * - connect-src 只有 'self' 和 .env.<mode> 里的 API 源
 * 用法：node scripts/check-h5-build.mjs <mode>
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import h5Budget from '../config/h5-budget.json' with { type: 'json' }

const { startupJsBudget: budget } = h5Budget

const mode = process.argv[2]
if (!mode) throw new Error('用法：node scripts/check-h5-build.mjs <development|test|production>')
for (const file of [`.env.${mode}.local`, `.env.${mode}`, '.env.local', '.env']) {
  if (fs.existsSync(file)) process.loadEnvFile(file)
}

// 去掉注释后再解析：注释里的 meta / script 对浏览器无效，不能让它们骗过检查
const html = fs.readFileSync('dist/h5/index.html', 'utf8').replace(/<!--[\s\S]*?-->/g, '')
const problems = []
const metas = [...html.matchAll(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"\s*\/?>/gi)]
if (metas.length !== 1) problems.push(`CSP meta 必须恰好 1 个，实际 ${metas.length} 个`)
const head = /<head[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? ''
if (metas.length === 1 && !head.includes(metas[0][0])) problems.push('CSP meta 必须位于 <head> 内')
const policy = metas[0]?.[1] ?? ''

// 浏览器只认同名指令的第一个；出现重复直接判失败，避免检查与实际生效的策略不一致
const directives = {}
for (const part of policy.split(';')) {
  const [name, ...values] = part.trim().split(/\s+/)
  if (!name) continue
  if (name.toLowerCase() in directives) problems.push(`CSP 指令重复：${name}`)
  else directives[name.toLowerCase()] = values
}
const scriptSrc = directives['script-src'] ?? []
for (const bad of ["'unsafe-inline'", "'unsafe-eval'"]) {
  if (scriptSrc.includes(bad)) problems.push(`script-src 不允许 ${bad}`)
}
for (const [, code] of html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
  if (code.trim() === '') continue
  const hash = `'sha256-${createHash('sha256').update(code).digest('base64')}'`
  if (!scriptSrc.includes(hash)) problems.push(`内联脚本缺少哈希 ${hash}`)
}
const apiBaseUrl = process.env.TARO_APP_API_BASE_URL ?? ''
const expectedConnect =
  mode === 'development' && apiBaseUrl.startsWith('/') ? "'self'" : `'self' ${new URL(apiBaseUrl).origin}`
const connect = directives['connect-src'] ?? []
if (connect.join(' ') !== expectedConnect)
  problems.push(`connect-src 应为 ${expectedConnect}，实际：${connect.join(' ')}`)

const publicPath = process.env.H5_PUBLIC_PATH ?? '/'
const origin = 'https://build.invalid'
const scripts = new Set()
for (const [tag, name] of html.matchAll(/<(script|link)\b[^>]*>/gi)) {
  const attrs = Object.fromEntries(
    [...tag.matchAll(/\s+([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)].map(([, key, quoted, single, bare]) => [
      key.toLowerCase(),
      quoted ?? single ?? bare
    ])
  )
  const rel = attrs.rel?.toLowerCase()
  const preloadsScript = rel === 'modulepreload' || (rel === 'preload' && attrs.as?.toLowerCase() === 'script')
  const src = name.toLowerCase() === 'script' ? attrs.src : preloadsScript && attrs.href
  if (!src) continue
  const url = new URL(src, origin + publicPath)
  if (url.origin !== origin || !url.pathname.startsWith(publicPath)) {
    problems.push(`首屏脚本无法计入本地预算：${src}`)
    continue
  }
  scripts.add(url.pathname.slice(publicPath.length))
}
if (!scripts.size) problems.push('index.html 未引用首屏脚本')
// Rollup 的模块清单在压缩后仍能定位被混入 vendors 或 common 的插件。
const { homeChunk, chunks } = JSON.parse(fs.readFileSync('dist/h5/capacitor-chunks.json', 'utf8'))
const initialChunks = new Set([...scripts, homeChunk])
for (const file of initialChunks) {
  const chunk = chunks[file]
  if (!chunk) {
    problems.push(`构建清单缺少首屏脚本：${file}`)
    continue
  }
  if (chunk.pluginPackages.length) {
    problems.push(`首屏脚本含 Capacitor 插件或其依赖：${file} (${chunk.pluginPackages.join(', ')})`)
  }
  for (const imported of chunk.imports) initialChunks.add(imported)
}
const sizes = [...initialChunks]
  .filter((file) => chunks[file])
  .map((file) => ({
    file,
    bytes: gzipSync(fs.readFileSync(path.join('dist/h5', file)), { level: 9 }).length
  }))
const total = sizes.reduce((sum, { bytes }) => sum + bytes, 0)
if (total > budget) {
  const breakdown = sizes.map(({ file, bytes }) => `${file}: ${bytes} B`).join('\n    ')
  problems.push(`首屏 JS gzip -9 ${total} B > ${budget} B\n    ${breakdown}`)
}

if (problems.length > 0) {
  console.error(`H5 构建产物检查失败：\n${problems.map((p) => `  - ${p}`).join('\n')}`)
  process.exit(1)
}
console.log(`H5 构建产物检查通过（CSP，connect-src ${expectedConnect}；首屏 JS gzip -9 ${total} / ${budget} B）`)
