import { isJsonObject, type Schema } from '@/utils/json'
import { err, ok, type Result } from '@/utils/result'
import { createStore } from '@/utils/store'
import type * as AuthSchemas from './auth-schemas'
import { DEVICE_HEADER } from './device-id'
import { responseBusinessCode, type HttpClient, type Middleware, type Next } from './http-client'
import type { HttpRequest, HttpResponse, KeyValueStore, Wait } from './ports'
import { SESSION_MARKER } from './session-marker'

const CAPTCHA = '/auth/captcha'
const LOGIN = '/auth/login'
const REFRESH = '/auth/refresh'
const INFO = '/auth/info'
const LOGOUT = '/auth/logout'
const CHANGE_PASSWORD = '/system/user/profile/password'
const PUBLIC_PATHS = new Set(['/crypto/handshake', '/crypto/server-key', CAPTCHA, LOGIN, REFRESH])
const REFRESH_CONFLICT_DELAY_MS = 150
const PASSWORD_CHANGE_REQUIRED = 40301

const imagePattern = /^(?:data:image\/(?:png|jpeg|gif|webp);base64,)?[A-Za-z0-9+/]+={0,2}$/
const isCaptchaImage = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 1024 * 1024 && imagePattern.test(value)

const captchaSchema: Schema<{ key: string; image: string; length: number }> = {
  safeParse(value) {
    if (!isJsonObject(value)) return { success: false }
    const { key, image, length } = value
    if (typeof key !== 'string' || !key || !isCaptchaImage(image)) return { success: false }
    if (typeof length !== 'number' || !Number.isSafeInteger(length) || length <= 0) return { success: false }
    return {
      success: true,
      data: { key, image: image.startsWith('data:') ? image : `data:image/png;base64,${image}`, length }
    }
  }
}
const emptyResponseSchema: Schema<unknown> = { safeParse: (data) => ({ success: true, data }) }

export interface AuthState {
  phase: 'initial' | 'active' | 'expired' | 'signedOut'
  accessToken: string | null
  user: AuthSchemas.UserProfile | null
  pwdResetRequired: boolean
}

interface LoginInput {
  username: string
  password: string
  captchaKey?: string
  captchaCode?: string
  rememberMe: boolean
}

interface ChangePasswordInput {
  oldPassword: string
  newPassword: string
}

interface AuthOptions {
  loadSchemas: () => Promise<typeof AuthSchemas>
  client: () => HttpClient
  wire: HttpClient
  deviceId: () => Promise<string>
  keyValueStore: KeyValueStore
  wait: Wait
}

const emptyState: AuthState = { phase: 'initial', accessToken: null, user: null, pwdResetRequired: false }
const signedOut = () => err('unauthenticated', '登录已失效，请重新登录', 401)
const switchingSession = () => err('conflict', '会话正在切换，请稍后重试', 409)

const isUnauthorized = (res: HttpResponse): boolean => res.status === 401 || responseBusinessCode(res) === 401

export function createAuth({ loadSchemas, client, wire, deviceId, keyValueStore, wait }: AuthOptions) {
  const store = createStore(emptyState)
  const markSession = () => keyValueStore.set(SESSION_MARKER, '1').catch(() => undefined)
  let sessionId: string | undefined
  let generation = 0
  let transition: string | undefined
  let refreshFlight: Promise<Result<string>> | undefined
  let restoreFlight: Promise<Result<AuthSchemas.UserProfile>> | undefined

  async function clear(invalid: boolean): Promise<void> {
    generation++
    sessionId = undefined
    store.set({ ...emptyState, phase: invalid ? 'expired' : 'signedOut' })
    await keyValueStore.remove(SESSION_MARKER).catch(() => undefined)
  }

  function requirePasswordChange(): void {
    const state = store.get()
    if (state.accessToken && !state.pwdResetRequired) store.set({ ...state, pwdResetRequired: true })
  }

  async function withAuthSchemas<T>(request: (schemas: typeof AuthSchemas) => Promise<Result<T>>) {
    const schemas = await loadSchemas().catch(() => undefined)
    return schemas ? request(schemas) : err('network', '无法加载登录服务，请稍后重试')
  }

  const submitRefresh = () =>
    withAuthSchemas(({ tokenSchema }) => wire.request({ method: 'POST', path: REFRESH, schema: tokenSchema }))

  async function refreshCurrentSession(): Promise<Result<string>> {
    if (store.get().phase === 'initial' && (await keyValueStore.get(SESSION_MARKER).catch(() => null)) === null) {
      store.set({ ...emptyState, phase: 'signedOut' })
      return signedOut()
    }
    let result = await submitRefresh()
    if (!result.ok && result.error.code === 'conflict') {
      await wait(REFRESH_CONFLICT_DELAY_MS)
      result = await submitRefresh()
    }
    if (!result.ok) {
      if (result.error.code === 'unauthenticated') await clear(true)
      if (result.error.code === 'password_change_required') requirePasswordChange()
      return result
    }

    if (sessionId && sessionId !== result.value.sessionId) {
      await clear(true)
      return signedOut()
    }

    await markSession()
    sessionId = result.value.sessionId
    store.set({ ...store.get(), phase: 'active', accessToken: result.value.accessToken })
    return ok(result.value.accessToken)
  }

  function refresh(forPath?: string): Promise<Result<string>> {
    const phase = store.get().phase
    if (phase === 'expired' || phase === 'signedOut') return Promise.resolve(signedOut())
    if (refreshFlight) return refreshFlight
    if (transition && forPath !== transition) return Promise.resolve(switchingSession())
    refreshFlight = refreshCurrentSession().finally(() => {
      refreshFlight = undefined
    })
    return refreshFlight
  }

  async function withTransition<T>(path: string, operation: () => Promise<Result<T>>): Promise<Result<T>> {
    if (transition) return switchingSession()
    transition = path
    try {
      await refreshFlight
      return await operation()
    } finally {
      transition = undefined
    }
  }

  async function send(
    req: HttpRequest,
    next: Next,
    token: string | null,
    current: number
  ): Promise<Result<HttpResponse>> {
    const headers = Object.fromEntries(
      Object.entries(req.headers).filter(([key]) => !/^(authorization|x-device-id)$/i.test(key))
    )
    headers[DEVICE_HEADER] = await deviceId()
    if (current !== generation) return signedOut()
    if (token) headers.Authorization = `Bearer ${token}`
    const result = await next({ ...req, headers })
    if (current !== generation) return signedOut()
    if (result.ok && responseBusinessCode(result.value) === PASSWORD_CHANGE_REQUIRED) requirePasswordChange()
    return result
  }

  const middleware: Middleware = async (req, next) => {
    const path = req.path.split('?', 1)[0]
    const current = generation
    if (PUBLIC_PATHS.has(path)) return send(req, next, null, current)

    const token = store.get().accessToken
    const result = await send(req, next, token, current)
    if (!result.ok || !isUnauthorized(result.value)) return result

    const latest = store.get().accessToken
    if (latest && latest !== token) return send(req, next, latest, current)
    const fresh = await refresh(path)
    return fresh.ok ? send(req, next, fresh.value, current) : fresh
  }

  async function info(): Promise<Result<AuthSchemas.UserProfile>> {
    const current = generation
    const result = await withAuthSchemas(({ userSchema }) =>
      client().request({ method: 'GET', path: INFO, schema: userSchema })
    )
    if (current !== generation) return signedOut()
    if (result.ok && store.get().accessToken) {
      const state = store.get()
      store.set({
        ...state,
        user: result.value,
        pwdResetRequired: state.pwdResetRequired || result.value.pwdResetRequired === true
      })
    }
    return result
  }

  async function restoreCurrentSession(): Promise<Result<AuthSchemas.UserProfile>> {
    const current = generation
    if (!store.get().accessToken) {
      const token = await refresh()
      if (!token.ok) return token
    }
    return current === generation ? info() : signedOut()
  }

  function restore(): Promise<Result<AuthSchemas.UserProfile>> {
    const user = store.get().user
    if (user) return Promise.resolve(ok(user))
    restoreFlight ??= restoreCurrentSession().finally(() => {
      restoreFlight = undefined
    })
    return restoreFlight
  }

  const login = (input: LoginInput) =>
    withTransition(LOGIN, async () => {
      const id = await deviceId()
      const result = await withAuthSchemas(({ loginSchema }) =>
        wire.request({ method: 'POST', path: LOGIN, schema: loginSchema, body: { ...input, deviceId: id } })
      )
      if (!result.ok) return result
      await markSession()
      generation++
      sessionId = result.value.sessionId
      const { accessToken, pwdResetRequired } = result.value
      store.set({ phase: 'active', accessToken, user: null, pwdResetRequired })
      return ok(undefined)
    })

  const changePassword = (input: ChangePasswordInput) =>
    withTransition(CHANGE_PASSWORD, async () => {
      const result = await client().request({
        method: 'PUT',
        path: CHANGE_PASSWORD,
        schema: emptyResponseSchema,
        body: input
      })
      if (result.ok) await clear(false)
      return result
    })

  const logout = () =>
    withTransition(LOGOUT, async () => {
      const result = await client().request({ method: 'POST', path: LOGOUT, schema: emptyResponseSchema })
      if (result.ok) await clear(false)
      return result
    })

  return {
    store: { get: store.get, subscribe: store.subscribe },
    middleware,
    login,
    info,
    refresh: () => refresh(),
    restore,
    logout,
    changePassword,
    captcha: () => wire.request({ method: 'GET', path: CAPTCHA, schema: captchaSchema })
  }
}
