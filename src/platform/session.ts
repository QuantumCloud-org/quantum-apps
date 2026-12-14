import { appEnv } from '@/config/env'
import { createAuth } from '@/services/auth'
import { createDeviceId, withDeviceId } from '@/services/device-id'
import { createE2eSession } from '@/services/e2e-session'
import { createE2eMiddleware } from '@/services/e2e-transport'
import { createHttpClient } from '@/services/http-client'
import { createHttp } from './http.h5'
import { newUuid } from './random'
import { keyValueStore } from './storage'
import { webCrypto } from './web-crypto'

const httpTransport = createHttp(appEnv.api.baseUrl, appEnv.api.timeoutMs)

const clientOptions = { transport: httpTransport, newTraceId: newUuid }
const deviceId = createDeviceId(keyValueStore, newUuid)
const deviceHeader = withDeviceId(deviceId)
const bare = createHttpClient({ ...clientOptions, middlewares: [deviceHeader] })
const loadSchemas = () => import('@/services/e2e-schemas')
const session = createE2eSession({
  loadSchemas,
  client: bare,
  mode: appEnv.mode,
  pinnedServerKey: appEnv.api.e2eServerKeySpki,
  deviceId,
  crypto: webCrypto,
  now: Date.now
})
const e2e = createE2eMiddleware({ loadSchemas, session, crypto: webCrypto, now: Date.now })
const wire = createHttpClient({ ...clientOptions, middlewares: [deviceHeader, e2e] })

export const auth = createAuth({
  loadSchemas: () => import('@/services/auth-schemas'),
  client: () => http,
  wire,
  deviceId,
  keyValueStore,
  wait: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))
})

// 鉴权重放时，内层 E2E 会生成新的 nonce 和 IV。
export const http = createHttpClient({ ...clientOptions, middlewares: [auth.middleware, e2e] })
