import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { PAGES } from '../../src/config/routes'

test('AC3 H5 静态登录首帧', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'quantum-h5-shell-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  for (const file of ['src', 'config', 'scripts', 'tsconfig.json', 'babel.config.js', 'package.json']) {
    cpSync(file, join(cwd, file), { recursive: true })
  }
  symlinkSync(resolve('node_modules'), join(cwd, 'node_modules'), 'dir')
  const result = spawnSync('npm', ['run', 'build:h5:test'], {
    cwd,
    env: {
      ...process.env,
      TARO_APP_NAME: 'Quantum <&>',
      TARO_APP_API_BASE_URL: 'https://api.example.invalid',
      TARO_APP_API_TIMEOUT_MS: '10000',
      H5_PUBLIC_PATH: '/h5/'
    },
    encoding: 'utf8',
    timeout: 120_000
  })
  assert.equal(result.status, 0, result.stdout + result.stderr)
  const index = join(cwd, 'dist/h5/index.html')
  const html = readFileSync(index, 'utf8')
  const script = /<script data-login-shell>([\s\S]*?)<\/script>/.exec(html)?.[1]
  const template = /<template id="login-static-template">([\s\S]*?)<\/template>/.exec(html)?.[1]

  function start(hash: string, marker: string | null | Error, pathname = '/h5/', native = false) {
    assert.ok(script, '构建的 HTML 缺少静态首帧启动脚本')
    let visible = false
    let templatePresent = true
    const location = { hash, pathname }
    const events = new EventTarget()
    const shell = Object.assign(new EventTarget(), { remove: () => (visible = false) })
    runInNewContext(script, {
      document: {
        getElementById(id: string) {
          assert.equal(id, 'login-static-template')
          return {
            content: { firstElementChild: shell },
            remove: () => (templatePresent = false),
            replaceWith(element: unknown) {
              assert.equal(element, shell)
              templatePresent = false
              visible = true
            }
          }
        }
      },
      get localStorage() {
        if (marker instanceof Error) throw marker
        return {
          getItem(key: string) {
            assert.equal(key, 'auth.has-session')
            return marker
          }
        }
      },
      location,
      window: { Capacitor: native ? { isNativePlatform: () => true } : undefined },
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events)
    })
    assert.equal(templatePresent, false)
    return { visible: () => visible, location, events, shell, setMarker: (value: string) => (marker = value) }
  }

  await t.test('AC3 仅无会话标记的根路径和登录路由显示首帧', () => {
    for (const hash of ['', '#/', `#${PAGES.login.url}`, `#${PAGES.login.url}?redirect=%2Fpages%2Fmine%2Findex`]) {
      assert.equal(start(hash, null).visible(), true, hash)
      assert.equal(start(hash, '1').visible(), false, hash)
      assert.equal(start(hash, '').visible(), false, hash)
      assert.equal(start(hash, null, '/h5/', true).visible(), false, hash)
    }
    for (const hash of [`#${PAGES.users.url}`, `#${PAGES.login.url}-other`, '#unknown']) {
      assert.equal(start(hash, null).visible(), false, hash)
      assert.equal(start(hash, '1').visible(), false, hash)
    }
    assert.equal(start('', null, '/h5/index.html').visible(), true)
    assert.equal(start('', null, `/h5/${PAGES.login.path}`).visible(), true)
    assert.equal(start('', null, '/index.html', true).visible(), false)
    assert.equal(start('', null, PAGES.users.url).visible(), false)
    assert.equal(start('', new Error('localStorage denied')).visible(), false)
  })

  await t.test('AC3 React 接管或加载期间改路由、建立会话后移除首帧', () => {
    const takeover = start('', null)
    assert.equal(takeover.visible(), true)
    takeover.shell.dispatchEvent(new Event('login-shell-ready'))
    assert.equal(takeover.visible(), false)
    const redirect = start('', null)
    redirect.location.hash = `#${PAGES.login.url}?normalized=true`
    redirect.events.dispatchEvent(new Event('hashchange'))
    assert.equal(redirect.visible(), true)
    redirect.location.hash = `#${PAGES.users.url}`
    redirect.events.dispatchEvent(new Event('hashchange'))
    assert.equal(redirect.visible(), false)
    const newSession = start('', null)
    newSession.setMarker('1')
    newSession.events.dispatchEvent(new Event('storage'))
    assert.equal(newSession.visible(), false)
  })

  await t.test('AC3 资源加载失败或未处理的拒绝不提前撤掉首帧', () => {
    for (const type of ['error', 'unhandledrejection']) {
      const failed = start('', null)
      failed.events.dispatchEvent(new Event(type))
      assert.equal(failed.visible(), true, type)
    }
  })

  await t.test('AC3 头图标记和关键样式随 HTML 到达且对读屏隐藏', () => {
    assert.ok(template, '构建的 HTML 缺少静态头图模板')
    assert.match(template, /^<div id="login-static-shell"[^>]*aria-hidden="true"[^>]*\binert\b/)
    assert.match(template, /<div class="title" role="heading" aria-level="1">Quantum &lt;&amp;&gt;<\/div>/)
    const critical = /<style data-login-shell>([^<]+)<\/style>/.exec(html)?.[1]
    assert.ok(critical)
    assert.match(critical, /#login-static-shell \.title\{[^}]*font-size:32px/)
    assert.match(critical, /prefers-color-scheme:\s*dark/)
    assert.match(critical, /safe-area-inset-top/)
  })

  await t.test('AC3 CSP 为预压缩 HTML 中的首帧脚本保留正确的哈希', () => {
    assert.ok(script, '构建的 HTML 缺少静态首帧启动脚本')
    const scriptSrc = /script-src ([^;]+)/.exec(html)?.[1].split(' ')
    assert.ok(scriptSrc)
    const hash = createHash('sha256').update(script).digest('base64')
    assert.ok(scriptSrc.includes(`'sha256-${hash}'`))
    assert.ok(scriptSrc.every((source) => source === "'self'" || /^'sha256-/.test(source)))
    assert.equal(gunzipSync(readFileSync(`${index}.gz`)).toString(), html)
    assert.equal(brotliDecompressSync(readFileSync(`${index}.br`)).toString(), html)
  })
})
