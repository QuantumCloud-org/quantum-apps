import assert from 'node:assert/strict'
import test from 'node:test'
import { webCrypto } from '../../src/platform/web-crypto'

test('UTF-8 round trips multibyte characters through the platform port', () => {
  const text = '政务服务 ✓ abc'
  assert.deepEqual(webCrypto.utf8Encode(text), Uint8Array.from(Buffer.from(text, 'utf8')))
  assert.equal(webCrypto.utf8Decode(webCrypto.utf8Encode(text)), text)
})
