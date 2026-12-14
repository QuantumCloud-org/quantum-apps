import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import React from 'react'
import { PAGES } from '@/config/routes'
import type { AuthState } from '@/services/auth'
import { err } from '@/utils/result'
import { decideRoute } from '../../src/platform/route-access'

const member = { username: 'test', roles: [], permissions: ['system:user:list'] }
const active = { phase: 'active', accessToken: 'test-token', pwdResetRequired: false, user: member } satisfies AuthState

test('protected routes require login and authenticated visitors to login go home', () => {
  assert.equal(decideRoute('users', { ...active, phase: 'signedOut', user: null }), 'login')
  assert.equal(decideRoute('login', active), 'home')
})

test('password reset takes priority and the password page can render', () => {
  const reset = { ...active, pwdResetRequired: true, user: null }
  assert.equal(decideRoute('users', reset), 'changePassword')
  assert.equal(decideRoute('login', reset), 'changePassword')
  assert.equal(decideRoute('changePassword', reset), 'allow')
})

test('permission-gated pages wait for the profile and deny only without the permission', () => {
  assert.equal(decideRoute('users', { ...active, user: null }), 'pending')
  assert.equal(decideRoute('users', { ...active, user: { ...member, permissions: [] } }), 'forbidden')
  assert.equal(decideRoute('users', active), 'allow')
  assert.equal(decideRoute('users', { ...active, user: { ...member, permissions: ['*:*:*'] } }), 'allow')
})

test('guard restores redirect, distinguishes password completion, renders 403 and blocks denied navigation', async (t) => {
  let state: AuthState = { ...active, phase: 'signedOut', user: null }
  let page: keyof typeof PAGES = 'users'
  let params: Record<string, string> = { tab: 'recent' }
  let routerError: Error | undefined
  const destinations: string[] = []
  const notices: string[] = []
  const taro = {
    reLaunch: async ({ url }: { url: string }) => {
      destinations.push(url)
    },
    navigateTo: async ({ url }: { url: string }) => {
      destinations.push(url)
    },
    getCurrentPages: () => [{ route: PAGES[page].path }],
    useRouter: () => {
      if (routerError) throw routerError
      return { params }
    },
    showToast: async ({ title }: { title: string }) => {
      notices.push(title)
    }
  }
  const auth = {
    store: { subscribe: () => () => undefined, get: () => state },
    restore: async () => err('unauthenticated', '登录')
  }
  const ports: {
    taro: typeof taro
    auth: typeof auth
    decideRoute: typeof decideRoute
    navigation?: unknown
    createLogger: () => { error: () => void }
  } = {
    taro,
    auth,
    decideRoute,
    createLogger: () => ({ error() {} })
  }
  const key = 'quantum-route-guard-test'
  const prefix = `test:${key}:`
  Object.defineProperty(globalThis, '__APP_ENV__', { configurable: true, value: { mode: 'test' } })
  Object.defineProperty(globalThis, key, { configurable: true, value: ports })
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === '@tarojs/taro') return { shortCircuit: true, url: prefix + 'ports.taro' }
      if (specifier === '@/platform') return { shortCircuit: true, url: prefix + 'ports' }
      if (specifier === './session' && context.parentURL?.includes('/platform/navigation.'))
        return { shortCircuit: true, url: prefix + 'ports' }
      if (specifier === '@tarojs/components') return { shortCircuit: true, url: prefix + '{} ' }
      if (specifier.endsWith('.scss')) return { shortCircuit: true, url: prefix + '{}' }
      return next(specifier, context)
    },
    load(url, context, next) {
      if (!url.startsWith(prefix)) return next(url, context)
      return {
        shortCircuit: true,
        format: 'commonjs',
        source: `const ports=globalThis['${key}'];module.exports=${url.slice(prefix.length)}`
      }
    }
  })
  t.after(() => {
    hooks.deregister()
    Reflect.deleteProperty(globalThis, key)
    Reflect.deleteProperty(globalThis, '__APP_ENV__')
  })
  const effects: React.EffectCallback[] = []
  const refs: { current: unknown }[] = []
  let refIndex = 0
  t.mock.method(React, 'useSyncExternalStore', (_subscribe: unknown, get: () => unknown) => get())
  t.mock.method(React, 'useLayoutEffect', (effect: React.EffectCallback) => effects.push(effect))
  t.mock.method(React, 'useEffect', (effect: React.EffectCallback) => effects.push(effect))
  t.mock.method(React, 'useState', (value: unknown) => [value, () => undefined])
  t.mock.method(React, 'useRef', (value: unknown) => refs[refIndex++] ?? (refs[refIndex - 1] = { current: value }))
  t.mock.method(React, 'useCallback', (callback: unknown) => callback)
  const { navigation } = await import('../../src/platform/navigation')
  ports.navigation = navigation
  const { guardPage } = await import('../../src/components/route-guard')
  const { ErrorBoundary } = await import('../../src/components/error-boundary')
  const { ResultView } = await import('../../src/components/ui/result')
  const { useRouteGuard } = await import('../../src/hooks/use-route-guard')

  function render<T>(view: () => T) {
    refIndex = 0
    const result = view()
    for (const effect of effects.splice(0)) effect()
    return result
  }

  function open(SafePage: () => React.ReactElement) {
    const boundary = render(SafePage)
    assert.equal(boundary.type, ErrorBoundary)
    const { type: GuardedPage } = boundary.props.children as React.ReactElement
    return render(GuardedPage as () => React.ReactElement)
  }

  const guard = () => render(() => useRouteGuard(page))
  const target = `${PAGES.users.url}?tab=recent`
  assert.equal(guard().allowed, false)
  assert.deepEqual(destinations.splice(0), [`${PAGES.login.url}?redirect=${encodeURIComponent(target)}`])
  page = 'login'
  params = { redirect: encodeURIComponent(target) }
  refs.length = 0
  assert.equal(guard().allowed, true)
  state = active
  assert.equal(guard().allowed, false)
  assert.deepEqual(destinations.splice(0), [target])
  refs.length = 0
  guard()
  assert.deepEqual(destinations.splice(0), [PAGES.home.url])

  page = 'users'
  params = {}
  state = { ...active, pwdResetRequired: true }
  guard()
  assert.deepEqual(destinations.splice(0), [PAGES.changePassword.url])
  page = 'changePassword'
  refs.length = 0
  assert.equal(guard().allowed, true)
  state = { ...active, phase: 'signedOut', user: null }
  guard()
  assert.deepEqual(destinations.splice(0), [PAGES.login.url])
  refs.length = 0
  guard()
  assert.deepEqual(destinations.splice(0), [
    `${PAGES.login.url}?redirect=${encodeURIComponent(PAGES.changePassword.url)}`
  ])

  page = 'users'
  refs.length = 0
  state = { ...active, user: { ...member, permissions: [] } }
  const Content = () => assert.fail('denied business content must not mount')
  const guarded = open(guardPage(page, Content))
  assert.equal(guarded.props.children.type, ResultView)
  assert.equal(guarded.props.children.props.kind, 'forbidden')
  assert.equal(await navigation.to('users'), false)
  assert.deepEqual(destinations, [])
  assert.deepEqual(notices, ['没有权限访问此页面'])

  await t.test('AC3 登录提交才接管，守卫和页面错误位于错误边界内', () => {
    const handoff = t.mock.fn()
    const shell = new EventTarget()
    shell.addEventListener('login-shell-ready', handoff)
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: () => shell } })
    t.after(() => Reflect.deleteProperty(globalThis, 'document'))
    page = 'login'
    refs.length = 0
    state = { ...active, phase: 'initial', user: null }
    const pageError = new Error('page render')
    const LoginContent = () => {
      throw pageError
    }
    const safe = guardPage(page, LoginContent)
    open(safe)
    assert.equal(handoff.mock.callCount(), 0)

    routerError = new Error('guard hook')
    assert.throws(() => open(safe), routerError)
    routerError = undefined
    effects.length = 0
    state = { ...active, phase: 'signedOut', user: null }
    const view = open(safe)
    const [content, release] = view.props.children as React.ReactElement[]
    assert.equal(content.type, LoginContent)
    assert.throws(() => (content.type as () => never)(), pageError)
    assert.equal(handoff.mock.callCount(), 0)
    render(release.type as () => null)
    assert.equal(handoff.mock.callCount(), 1)
  })
})
