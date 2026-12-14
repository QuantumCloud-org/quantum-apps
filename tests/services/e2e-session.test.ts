import assert from 'node:assert/strict'
import { createCipheriv, createECDH, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto'
import test from 'node:test'
import { createE2eSession } from '@/services/e2e-session'
import { createHttpClient } from '@/services/http-client'
import type { HttpPort } from '@/services/ports'
import { ok } from '@/utils/result'
import { webCrypto } from '../../src/platform/web-crypto'

const signer = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
const pinnedServerKey = signer.publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
const deviceId = 'test-device'

function setup({ mode = 'test', pin = pinnedServerKey, tamper = '' } = {}) {
  const calls: string[] = []
  const expectedKeys: Uint8Array[] = []
  const transport: HttpPort = {
    async send(req) {
      calls.push(req.path)
      if (req.path === '/crypto/server-key') {
        return ok({
          status: 200,
          headers: {},
          body: JSON.stringify({ code: 200, data: { v: 1, spki: pinnedServerKey } })
        })
      }
      assert.equal(req.path, '/crypto/handshake')
      assert.equal(req.headers['X-Device-Id'], deviceId)
      const request = JSON.parse(req.body ?? '')
      assert.equal(request.v, 1)
      const peer = createECDH('prime256v1')
      const serverPub = peer.generateKeys().toString('base64')
      const salt = randomBytes(32)
      const kid = randomBytes(16).toString('base64url')
      const secret = peer.computeSecret(Buffer.from(request.clientPub, 'base64'))
      expectedKeys.push(new Uint8Array(hkdfSync('sha256', secret, salt, 'quantum-e2e-v1', 32)))
      const transcript = ['quantum-e2e-v1', request.clientPub, serverPub, salt.toString('base64'), kid].join('|')
      const sig = sign('sha256', Buffer.from(transcript), { key: signer.privateKey, dsaEncoding: 'ieee-p1363' })
      const alternate = createECDH('prime256v1').generateKeys().toString('base64')
      const data = {
        v: 1,
        expiresIn: 60,
        serverPub: tamper === 'serverPub' ? alternate : serverPub,
        salt: (tamper === 'salt' ? randomBytes(32) : salt).toString('base64'),
        kid: tamper === 'kid' ? randomBytes(16).toString('base64url') : kid,
        sig: (tamper === 'sig' ? randomBytes(64) : sig).toString('base64')
      }
      return ok({ status: 200, headers: {}, body: JSON.stringify({ code: 200, data }) })
    }
  }
  const session = createE2eSession({
    loadSchemas: () => import('@/services/e2e-schemas'),
    client: createHttpClient({ transport, newTraceId: () => 'test-trace' }),
    mode,
    pinnedServerKey: pin,
    deviceId: async () => deviceId,
    crypto: webCrypto,
    now: Date.now
  })
  return { session, calls, expectedKeys }
}

test('accepts a P1363 signature and derives the same key as Node ECDH and HKDF', async () => {
  const { session, calls, expectedKeys } = setup({ mode: 'production' })
  const result = await session.acquire()
  assert.ok(result.ok)
  const iv = new Uint8Array(12)
  const message = new TextEncoder().encode('握手完成')
  const aad = 'test-aad'
  const openssl = createCipheriv('aes-256-gcm', expectedKeys[0], iv).setAAD(Buffer.from(aad))
  const ct = Buffer.concat([openssl.update(message), openssl.final(), openssl.getAuthTag()])
  assert.deepEqual(await result.value.cipher.decrypt(iv, Uint8Array.from(ct), aad), { ok: true, value: message })
  assert.deepEqual(calls, ['/crypto/handshake'])
})

for (const field of ['serverPub', 'salt', 'kid', 'sig']) {
  test(`rejects tampered handshake ${field} without caching a session`, async () => {
    const { session, calls } = setup({ tamper: field })
    assert.equal((await session.acquire()).ok, false)
    assert.equal((await session.acquire()).ok, false)
    assert.deepEqual(calls, ['/crypto/handshake', '/crypto/handshake'])
  })
}

test('production with no pin never requests the server key', async () => {
  const { session, calls } = setup({ mode: 'production', pin: '' })
  assert.equal((await session.acquire()).ok, false)
  assert.deepEqual(calls, [])
})

test('five concurrent acquisitions share one development key fetch and one handshake', async () => {
  const { session, calls } = setup({ pin: '' })
  const results = await Promise.all(Array.from({ length: 5 }, () => session.acquire()))
  assert.ok(results.every((result) => result.ok))
  assert.deepEqual(calls, ['/crypto/server-key', '/crypto/handshake'])
})
