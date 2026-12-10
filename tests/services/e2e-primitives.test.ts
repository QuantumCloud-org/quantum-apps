import assert from 'node:assert/strict'
import { createCipheriv } from 'node:crypto'
import test from 'node:test'
import { requestAad } from '@/services/e2e-primitives'
import { createAesGcm } from '../../src/platform/web-crypto'

const key = new Uint8Array(32).fill(7)
const iv = new Uint8Array(12).fill(4)
const plaintext = new TextEncoder().encode('{"message":"测试"}')
const { subtle } = globalThis.crypto
const cipher = async () =>
  createAesGcm(subtle, await subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt', 'decrypt']))
const wireAad = 'POST\n/auth/login?a=1%202\n1720000000000\nnonce\nkid'
const aad = requestAad({
  method: 'POST',
  path: '/auth/login?a=1%202',
  ts: '1720000000000',
  nonce: 'nonce',
  kid: 'kid'
})

test('AES-256-GCM matches direct Node WebCrypto and OpenSSL byte for byte', async () => {
  assert.equal(aad, wireAad)
  const webKey = await subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt'])
  const expected = await subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(wireAad) },
    webKey,
    plaintext
  )
  const openssl = createCipheriv('aes-256-gcm', key, iv).setAAD(new TextEncoder().encode(wireAad))
  const opensslBytes = Buffer.concat([openssl.update(plaintext), openssl.final(), openssl.getAuthTag()])
  assert.deepEqual(new Uint8Array(expected), new Uint8Array(opensslBytes))
  assert.deepEqual(await (await cipher()).encrypt(iv, plaintext, aad), { ok: true, value: new Uint8Array(expected) })
})

for (const [index, field] of ['method', 'path and query', 'timestamp', 'nonce', 'kid'].entries()) {
  test(`returns a Result error when AAD ${field} changes`, async () => {
    const aes = await cipher()
    const ciphertext = await aes.encrypt(iv, plaintext, wireAad)
    assert.ok(ciphertext.ok)
    const altered = wireAad
      .split('\n')
      .map((part, i) => (i === index ? `${part}-changed` : part))
      .join('\n')
    assert.equal((await aes.decrypt(iv, ciphertext.value, altered)).ok, false)
    assert.deepEqual(await aes.decrypt(iv, ciphertext.value, wireAad), { ok: true, value: plaintext })
  })
}
