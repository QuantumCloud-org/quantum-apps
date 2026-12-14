import assert from 'node:assert/strict'
import test from 'node:test'
import { z } from 'zod'
import { createAuth } from '@/services/auth'
import { createDeviceId, DEVICE_HEADER } from '@/services/device-id'
import { createHttpClient } from '@/services/http-client'
import type { HttpPort, HttpRequest, KeyValueStore } from '@/services/ports'
import { ok } from '@/utils/result'

const credentials = { username: 'test-fake-user', password: 'test-fake-password', rememberMe: true }
const device = '0beb23e7-17dd-47c8-bdd4-9d7932f1ecaf'
const user = { username: credentials.username, nickname: '测试用户', roles: ['test-role'], permissions: ['test:read'] }
const firstToken = 'test-fake-token-1'
const nextToken = 'test-fake-token-2'
const sessionId = 'test-session'
const sessionMarker = 'auth.has-session'
const loginData = { ...user, accessToken: firstToken, expiresIn: 120, sessionId, pwdResetRequired: false }
const refreshData = { accessToken: nextToken, expiresIn: 120, sessionId }

function response(code: number, data?: unknown, status = code) {
  return ok({ status, headers: {}, body: JSON.stringify({ code, data }) })
}

function setup(reply: (req: HttpRequest) => ReturnType<HttpPort['send']>, kvData = new Map<string, string>()) {
  const calls: HttpRequest[] = []
  const waits: number[] = []
  const kv: KeyValueStore = {
    get: async (key) => kvData.get(key) ?? null,
    set: async (key, value) => {
      kvData.set(key, value)
    },
    remove: async (key) => {
      kvData.delete(key)
    }
  }
  const deviceId = createDeviceId(kv, () => device)
  const transport: HttpPort = {
    async send(req) {
      calls.push(req)
      return reply(req)
    }
  }
  const options = { transport, newTraceId: () => 'test-trace' }
  const wire = createHttpClient({
    ...options,
    middlewares: [async (req, next) => next({ ...req, headers: { ...req.headers, [DEVICE_HEADER]: await deviceId() } })]
  })
  const auth = createAuth({
    loadSchemas: () => import('@/services/auth-schemas'),
    client: () => client,
    wire,
    deviceId,
    keyValueStore: kv,
    wait: async (ms: number) => {
      waits.push(ms)
    }
  })
  const client = createHttpClient({ ...options, middlewares: [auth.middleware] })
  const request = () => client.request({ method: 'GET', path: '/auth/info', schema: z.unknown() })
  return { auth, request, calls, waits, kvData }
}

test('login sends a consistent device ID and keeps the Bearer token only in memory', async () => {
  const { auth, request, calls, kvData } = setup(async (req) =>
    response(200, req.path === '/auth/login' ? loginData : user)
  )
  assert.ok((await auth.login(credentials)).ok)
  await request()
  assert.deepEqual(
    calls.map((req) => req.headers[DEVICE_HEADER]),
    [device, device]
  )
  assert.deepEqual(JSON.parse(calls[0].body ?? ''), { ...credentials, deviceId: device })
  assert.equal(calls[0].headers.Authorization, undefined)
  assert.equal(calls[1].headers.Authorization, `Bearer ${firstToken}`)
  assert.deepEqual(
    [...kvData],
    [
      ['auth.device-id', JSON.stringify(device)],
      [sessionMarker, '1']
    ]
  )
})

test('cold restore without a session marker signs out without calling the transport', async () => {
  const { auth, calls } = setup(async () => response(401))
  assert.ok(!(await auth.restore()).ok)
  assert.deepEqual(calls, [])
  assert.equal(auth.store.get().phase, 'signedOut')
})

test('cold restore with a session marker refreshes before loading the profile', async () => {
  const { auth, calls, kvData } = setup(
    async (req) => response(200, req.path === '/auth/refresh' ? refreshData : user),
    new Map([[sessionMarker, 'existing']])
  )
  assert.deepEqual(await auth.restore(), { ok: true, value: user })
  assert.deepEqual(
    calls.map((req) => req.path),
    ['/auth/refresh', '/auth/info']
  )
  assert.equal(kvData.get(sessionMarker), '1')
})

for (const code of [200, 401, 503]) {
  test(`three simultaneous 401s share one refresh; refresh status ${code}`, async () => {
    const { auth, request, calls, kvData } = setup(async (req) => {
      if (req.path === '/auth/login') return response(200, loginData)
      if (req.path === '/auth/refresh') return response(code, refreshData)
      return req.headers.Authorization === `Bearer ${nextToken}` ? response(200, user) : response(401)
    })
    assert.ok((await auth.login(credentials)).ok)
    let expirations = 0
    const unsubscribe = auth.store.subscribe(() => {
      if (auth.store.get().phase === 'expired') expirations++
    })
    const results = await Promise.all([request(), request(), request()])
    unsubscribe()
    const refreshes = calls.filter((req) => req.path === '/auth/refresh')
    assert.equal(refreshes.length, 1)
    assert.equal(refreshes[0].headers.Authorization, undefined)
    assert.equal(refreshes[0].headers[DEVICE_HEADER], device)
    assert.equal(
      calls.filter((req) => req.headers.Authorization === `Bearer ${nextToken}`).length,
      code === 200 ? 3 : 0
    )
    assert.equal(auth.store.get().accessToken, code === 200 ? nextToken : code === 503 ? firstToken : null)
    assert.equal(auth.store.get().phase, code === 401 ? 'expired' : 'active')
    assert.equal(expirations, code === 401 ? 1 : 0)
    assert.equal(kvData.has(sessionMarker), code !== 401)
    for (const result of results) {
      if (code === 200) assert.ok(result.ok)
      else {
        assert.ok(!result.ok)
        assert.equal(result.error.bizCode, code)
      }
    }
  })
}

test('a late 401 from the superseded token replays without a second refresh', async () => {
  let finish = () => {}
  const deferred = new Promise<ReturnType<typeof response>>((resolve) => {
    finish = () => resolve(response(401))
  })
  let attempts = 0
  const { auth, request, calls } = setup(async (req) => {
    if (req.path === '/auth/login') return response(200, loginData)
    if (req.path === '/auth/refresh') return response(200, refreshData)
    if (req.headers.Authorization === `Bearer ${nextToken}`) return response(200, user)
    return attempts++ === 0 ? deferred : response(401)
  })
  assert.ok((await auth.login(credentials)).ok)
  const late = request()
  assert.ok((await request()).ok)
  finish()
  assert.ok((await late).ok)
  assert.equal(calls.filter((req) => req.path === '/auth/refresh').length, 1)
})

test('a 409 rotation conflict waits and retries once before silently restoring the user', async () => {
  let attempts = 0
  const { auth, waits, calls } = setup(
    async (req) => {
      if (req.path === '/auth/refresh' && attempts++ === 0) return response(409)
      return response(200, req.path === '/auth/refresh' ? refreshData : user)
    },
    new Map([
      ['auth.device-id', JSON.stringify(device)],
      [sessionMarker, '1']
    ])
  )
  const results = await Promise.all([auth.restore(), auth.restore()])
  assert.deepEqual(results, [
    { ok: true, value: user },
    { ok: true, value: user }
  ])
  assert.deepEqual(
    calls.map((req) => req.path),
    ['/auth/refresh', '/auth/refresh', '/auth/info']
  )
  assert.ok(waits.length === 1 && waits[0] > 0)
  assert.equal(calls[2].headers.Authorization, `Bearer ${nextToken}`)
  assert.deepEqual(auth.store.get().user, user)
})

test('the retry of a 409 surfaces a second conflict and stops', async () => {
  const { auth, waits, calls } = setup(async () => response(409), new Map([[sessionMarker, '1']]))
  const result = await auth.restore()
  assert.ok(!result.ok)
  assert.equal(result.error.code, 'conflict')
  assert.equal(calls.length, 2)
  assert.equal(waits.length, 1)
})

test('40301 and login flags require password change; success clears the session', async () => {
  const { auth, request, calls, kvData } = setup(async (req) => {
    if (req.path === '/auth/login') return response(200, { ...loginData, pwdResetRequired: true })
    if (req.path === '/auth/info') return response(40301, undefined, 403)
    return response(200)
  })
  assert.ok((await auth.login(credentials)).ok)
  assert.equal(auth.store.get().pwdResetRequired, true)
  const blocked = await request()
  assert.ok(!blocked.ok)
  assert.equal(blocked.error.code, 'password_change_required')
  assert.ok(
    (await auth.changePassword({ oldPassword: 'test-fake-old-password', newPassword: 'test-fake-new-password' })).ok
  )
  assert.equal(calls[2].path, '/system/user/profile/password')
  assert.equal(calls[2].method, 'PUT')
  assert.deepEqual(JSON.parse(calls[2].body ?? ''), {
    oldPassword: 'test-fake-old-password',
    newPassword: 'test-fake-new-password'
  })
  assert.equal(auth.store.get().accessToken, null)
  assert.equal(auth.store.get().pwdResetRequired, false)
  assert.equal(kvData.has(sessionMarker), false)
})

test('40301 from a protected request sets the password-change flag independently of login', async () => {
  const { auth, request } = setup(async (req) =>
    req.path === '/auth/login' ? response(200, loginData) : response(40301, undefined, 403)
  )
  assert.ok((await auth.login(credentials)).ok)
  assert.equal(auth.store.get().pwdResetRequired, false)
  assert.ok(!(await request()).ok)
  assert.equal(auth.store.get().pwdResetRequired, true)
})

test('logout clears local auth only on success and suppresses later refresh', async () => {
  let logouts = 0
  const { auth, request, calls, kvData } = setup(
    async (req) => {
      if (req.path === '/auth/login') return response(200, loginData)
      if (req.path === '/auth/logout') return response(logouts++ === 0 ? 503 : 200)
      return response(401)
    },
    new Map([[sessionMarker, '1']])
  )
  assert.ok((await auth.login(credentials)).ok)
  assert.ok(!(await auth.logout()).ok)
  assert.equal(auth.store.get().accessToken, firstToken)
  assert.equal(kvData.get(sessionMarker), '1')
  assert.ok((await auth.logout()).ok)
  assert.equal(auth.store.get().accessToken, null)
  assert.equal(kvData.has(sessionMarker), false)
  assert.ok(!(await request()).ok)
  assert.equal(calls.filter((req) => req.path === '/auth/refresh').length, 0)
})
