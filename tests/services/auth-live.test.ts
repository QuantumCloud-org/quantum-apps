import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { createAuth } from '@/services/auth'
import { withDeviceId } from '@/services/device-id'
import { createE2eSession } from '@/services/e2e-session'
import { createE2eMiddleware } from '@/services/e2e-transport'
import { createHttpClient } from '@/services/http-client'
import type { HttpPort } from '@/services/ports'
import { err, ok, type Result } from '@/utils/result'
import { webCrypto } from '../../src/platform/web-crypto'

const baseUrl = process.env.QUANTUM_LIVE_BASE_URL
const username = process.env.QUANTUM_LIVE_USERNAME
const password = process.env.QUANTUM_LIVE_PASSWORD
const cookieName = 'refresh_token'

function liveTransport(api: string) {
  let cookie: string | undefined
  let refreshSentWithCookie = false
  let logoutClearedCookie = false

  function captureCookie(headers: Headers, path: string): void {
    if (!path.startsWith('/auth/')) return
    const pair = headers
      .getSetCookie()
      .map((line) => line.split(';', 1)[0])
      .find((candidate) => candidate.startsWith(`${cookieName}=`))
    if (pair === undefined) return
    cookie = pair === `${cookieName}=` ? undefined : pair
    if (path === '/auth/logout' && !cookie) logoutClearedCookie = true
  }

  const transport: HttpPort = {
    async send(req) {
      const isAuth = req.path.startsWith('/auth/')
      const headers = { ...req.headers }
      // Node fetch has no browser cookie jar. Reproduce the /api/auth cookie scope when using the direct backend URL.
      if (isAuth && cookie) {
        headers.Cookie = cookie
        if (req.path === '/auth/refresh') refreshSentWithCookie = true
      }
      try {
        const response = await fetch(`${api}${req.path}`, {
          method: req.method,
          headers,
          body: req.body,
          redirect: 'manual',
          signal: AbortSignal.timeout(10000)
        })
        captureCookie(response.headers, req.path)
        return ok({
          status: response.status,
          headers: Object.fromEntries(response.headers),
          body: await response.text()
        })
      } catch {
        return err('network', '本机联调请求失败')
      }
    }
  }

  return {
    transport,
    refreshSentWithCookie: () => refreshSentWithCookie,
    logoutClearedCookie: () => logoutClearedCookie
  }
}

function expectOk<T>(result: Result<T>, step: string): T {
  if (!result.ok) assert.fail(`${step}: ${result.error.code} (${result.error.bizCode ?? 'no business code'})`)
  return result.value
}

test(
  'live backend: signed handshake, captcha, login, info, cookie refresh, logout and rejection',
  {
    skip:
      baseUrl && username && password
        ? false
        : 'Set QUANTUM_LIVE_BASE_URL, QUANTUM_LIVE_USERNAME and QUANTUM_LIVE_PASSWORD',
    timeout: 60000
  },
  async () => {
    if (!baseUrl || !username || !password) return
    const live = liveTransport(baseUrl.replace(/\/+$/, ''))
    const id = randomUUID()
    const deviceId = async () => id
    const deviceHeader = withDeviceId(deviceId)
    const options = { transport: live.transport, newTraceId: randomUUID }
    const bare = createHttpClient({ ...options, middlewares: [deviceHeader] })
    const session = createE2eSession({
      loadSchemas: () => import('@/services/e2e-schemas'),
      client: bare,
      mode: 'test',
      pinnedServerKey: null,
      deviceId,
      now: Date.now,
      crypto: webCrypto
    })
    const e2e = createE2eMiddleware({
      loadSchemas: () => import('@/services/e2e-schemas'),
      session,
      now: Date.now,
      crypto: webCrypto
    })
    const wire = createHttpClient({ ...options, middlewares: [deviceHeader, e2e] })
    const storage = new Map<string, string>()
    const auth = createAuth({
      loadSchemas: () => import('@/services/auth-schemas'),
      client: () => client,
      wire,
      deviceId,
      keyValueStore: {
        get: async (key) => storage.get(key) ?? null,
        set: async (key, value) => {
          storage.set(key, value)
        },
        remove: async (key) => {
          storage.delete(key)
        }
      },
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    })
    const client = createHttpClient({ ...options, middlewares: [auth.middleware, e2e] })

    expectOk(await session.acquire(), 'signed E2E handshake')
    const captcha = expectOk(await auth.captcha(), 'captcha')
    assert.ok(captcha.key && /^data:image\//.test(captcha.image))
    expectOk(await auth.login({ username, password, rememberMe: false }), 'encrypted login')
    try {
      const token = auth.store.get().accessToken
      assert.ok(Boolean(token), 'login returns an access token')
      const profile = expectOk(await auth.info(), 'user info')
      assert.ok(
        profile.username === username && Array.isArray(profile.permissions),
        'profile contains username and permissions'
      )
      const fresh = expectOk(await auth.refresh(), 'cookie refresh')
      assert.ok(fresh !== token, 'access token rotates')
      assert.ok(live.refreshSentWithCookie(), 'refresh sent the login cookie')
    } finally {
      expectOk(await auth.logout(), 'logout')
    }
    assert.ok(live.logoutClearedCookie(), 'logout clears the refresh cookie')
    const afterLogout = await auth.info()
    assert.ok(!afterLogout.ok)
    assert.equal(afterLogout.error.code, 'unauthenticated')
  }
)
