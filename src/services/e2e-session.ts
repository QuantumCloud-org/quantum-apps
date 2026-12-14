import { toBase64 } from '@/utils/encoding'
import { err, ok, type Result } from '@/utils/result'
import { DEVICE_HEADER } from './device-id'
import { decodeExact, E2E_PROTOCOL, E2E_VERSION, invalidCryptoResponse } from './e2e-primitives'
import type * as E2eSchemas from './e2e-schemas'
import type { HttpClient } from './http-client'
import type { Clock, CryptoPort, SessionCipher, VerifySignature } from './ports'

export interface E2eSessionKey {
  kid: string
  cipher: SessionCipher
  deviceId: string
  expiresAt: number
}

export interface E2eSession {
  acquire(): Promise<Result<E2eSessionKey>>
  invalidate(stale: E2eSessionKey): void
}

interface E2eSessionOptions {
  loadSchemas: () => Promise<typeof E2eSchemas>
  client: HttpClient
  mode: string
  pinnedServerKey: string | null
  deviceId: () => Promise<string>
  crypto: CryptoPort
  now: Clock
}

export function createE2eSession(options: E2eSessionOptions): E2eSession {
  let current: E2eSessionKey | undefined
  let flight: Promise<Result<E2eSessionKey>> | undefined
  let verify: VerifySignature | undefined

  async function getVerifier(serverKeySchema: typeof E2eSchemas.serverKeySchema): Promise<Result<VerifySignature>> {
    if (verify) return ok(verify)
    let spki = options.pinnedServerKey?.trim()
    if (!spki) {
      if (options.mode === 'production') return err('invalid_response', '未配置服务端签名公钥')
      const result = await options.client.request({
        method: 'GET',
        path: '/crypto/server-key',
        schema: serverKeySchema
      })
      if (!result.ok) return result
      spki = result.value.spki
    }
    const der = decodeExact(spki, 91)
    return der ? ok(await options.crypto.importVerifier(der)) : invalidCryptoResponse()
  }

  async function handshake(): Promise<Result<E2eSessionKey>> {
    const { serverKeySchema, handshakeSchema } = await options.loadSchemas()
    const verifier = await getVerifier(serverKeySchema)
    if (!verifier.ok) return verifier

    const exchange = await options.crypto.createExchange()
    const clientPub = toBase64(exchange.publicKey)
    const deviceId = await options.deviceId()
    const startedAt = options.now()
    const result = await options.client.request({
      method: 'POST',
      path: '/crypto/handshake',
      headers: { [DEVICE_HEADER]: deviceId },
      schema: handshakeSchema,
      body: { v: E2E_VERSION, clientPub }
    })
    if (!result.ok) return result
    const { kid, expiresIn, serverPub, salt, sig } = result.value
    const peer = decodeExact(serverPub, 65)
    const saltBytes = decodeExact(salt, 32)
    const signature = decodeExact(sig, 64)
    if (!peer || peer[0] !== 4 || !saltBytes || !signature) return invalidCryptoResponse()

    const transcript = [E2E_PROTOCOL, clientPub, serverPub, salt, kid].join('|')
    if (!(await verifier.value(signature, transcript))) return invalidCryptoResponse()
    const cipher = await exchange.deriveCipher(peer, saltBytes, E2E_PROTOCOL)
    verify = verifier.value
    current = { kid, cipher, deviceId, expiresAt: startedAt + expiresIn * 1000 }
    return ok(current)
  }

  return {
    acquire() {
      if (current && current.expiresAt > options.now()) return Promise.resolve(ok(current))
      flight ??= handshake()
        .catch(invalidCryptoResponse)
        .finally(() => {
          flight = undefined
        })
      return flight
    },
    invalidate(stale) {
      if (current === stale) current = undefined
    }
  }
}
