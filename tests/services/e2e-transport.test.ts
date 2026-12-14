import assert from 'node:assert/strict'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import test from 'node:test'
import { z } from 'zod'
import type { E2eSessionKey } from '@/services/e2e-session'
import { createE2eMiddleware } from '@/services/e2e-transport'
import { createHttpClient } from '@/services/http-client'
import type { HttpPort, HttpRequest } from '@/services/ports'
import { ok } from '@/utils/result'
import { createAesGcm, webCrypto } from '../../src/platform/web-crypto'

const responseData = { code: 200, data: 'test-response' }
const deviceId = 'test-device'
const now = () => 1720000000000

function setup(send: HttpPort['send']) {
  let current: E2eSessionKey | undefined
  const keys = new Map<string, Uint8Array>()
  const session = {
    async acquire() {
      if (!current) {
        const raw = webCrypto.randomBytes(32)
        const { subtle } = globalThis.crypto
        const key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
        current = {
          kid: `test-kid-${keys.size}`,
          cipher: createAesGcm(subtle, key),
          deviceId,
          expiresAt: now() + 60000
        }
        keys.set(current.kid, raw)
      }
      return ok(current)
    },
    invalidate(stale: E2eSessionKey) {
      if (current === stale) current = undefined
    }
  }
  const middleware = createE2eMiddleware({
    loadSchemas: () => import('@/services/e2e-schemas'),
    session,
    now,
    crypto: webCrypto
  })
  const client = createHttpClient({ transport: { send }, newTraceId: () => 'test-trace', middlewares: [middleware] })
  return { client, keys }
}

function decrypt(req: HttpRequest, key: Uint8Array) {
  const { 'X-E2E-Kid': kid, 'X-E2E-Iv': iv, 'X-E2E-Ts': ts, 'X-E2E-Nonce': nonce } = req.headers
  assert.equal(ts, String(now()))
  assert.equal(Buffer.from(nonce, 'base64').length, 16)
  assert.equal(Buffer.from(iv, 'base64').length, 12)
  assert.equal(req.headers['X-Device-Id'], deviceId)
  const body = req.body === undefined ? undefined : JSON.parse(req.body)
  if (body) {
    assert.deepEqual(Object.keys(body), ['ct'])
    assert.equal(req.headers['X-E2E-Ct'], undefined)
    assert.equal(req.headers['Content-Type'], 'application/json')
  }
  const ciphertext = Buffer.from(body?.ct ?? req.headers['X-E2E-Ct'], 'base64')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'))
  decipher.setAAD(Buffer.from([req.method, req.path, ts, nonce, kid].join('\n')))
  decipher.setAuthTag(ciphertext.subarray(-16))
  return Buffer.concat([decipher.update(ciphertext.subarray(0, -16)), decipher.final()]).toString('utf8')
}

function reply(key: Uint8Array, nonce: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(`resp\n${nonce}`))
  const ct = Buffer.concat([cipher.update(JSON.stringify(responseData)), cipher.final(), cipher.getAuthTag()])
  return ok({
    status: 200,
    headers: { 'x-e2e': '1' },
    body: JSON.stringify({ v: 1, iv: iv.toString('base64'), ct: ct.toString('base64') })
  })
}

for (const method of ['POST', 'GET'] as const) {
  test(`encrypts ${method} with complete headers and decrypts the authenticated response`, async () => {
    const body = method === 'POST' ? { password: 'test-fake-password' } : undefined
    const { client, keys } = setup(async (req) => {
      assert.equal(req.path, '/auth/info?x=a%20b')
      const key = keys.get(req.headers['X-E2E-Kid'])
      assert.ok(key)
      assert.equal(decrypt(req, key), body === undefined ? '' : JSON.stringify(body))
      return reply(key, req.headers['X-E2E-Nonce'])
    })
    assert.deepEqual(
      await client.request({ method, path: '/auth/info', query: { x: 'a b' }, body, schema: z.string() }),
      { ok: true, value: responseData.data }
    )
  })
}

for (const path of ['/crypto/handshake', '/crypto/server-key', '/auth/captcha']) {
  test(`sends ${path} as plaintext`, async () => {
    const { client, keys } = setup(async (req) => {
      assert.equal(req.headers['X-E2E-Kid'], undefined)
      return ok({ status: 200, headers: {}, body: JSON.stringify(responseData) })
    })
    assert.equal((await client.request({ method: 'GET', path, schema: z.string() })).ok, true)
    assert.equal(keys.size, 0)
  })
}

for (const repeatFailure of [false, true]) {
  test(`40011 retries with a new handshake and nonce (second attempt fails: ${repeatFailure})`, async () => {
    const nonces: string[] = []
    const { client, keys } = setup(async (req) => {
      nonces.push(req.headers['X-E2E-Nonce'])
      if (nonces.length === 1 || repeatFailure) {
        return ok({ status: 400, headers: {}, body: '{"code":40011}' })
      }
      const key = keys.get(req.headers['X-E2E-Kid'])
      assert.ok(key)
      assert.equal(decrypt(req, key), '')
      return reply(key, req.headers['X-E2E-Nonce'])
    })
    const result = await client.request({ method: 'GET', path: '/auth/info', schema: z.string() })
    assert.equal(result.ok, !repeatFailure)
    if (!result.ok) assert.equal(result.error.bizCode, 40011)
    assert.equal(keys.size, 2)
    assert.equal(nonces.length, 2)
    assert.equal(new Set(nonces).size, 2)
  })
}

test('rejects a forged plaintext success or authentication failure', async () => {
  for (const code of [200, 401, 40301]) {
    const { client } = setup(async () =>
      ok({ status: code === 40301 ? 403 : code, headers: {}, body: JSON.stringify({ code }) })
    )
    const result = await client.request({ method: 'GET', path: '/auth/info', schema: z.unknown() })
    assert.ok(!result.ok)
    assert.equal(result.error.code, 'invalid_response')
  }
})
