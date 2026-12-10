import { invalidCryptoResponse, IV_BYTES } from '@/services/e2e-primitives'
import type { Bytes, CryptoPort, SessionCipher } from '@/services/ports'
import { ok } from '@/utils/result'
import { randomBytes } from './random'

const encoder = new TextEncoder()
const decoder = new TextDecoder(undefined, { fatal: true, ignoreBOM: true })
const utf8Encode = (text: string) => encoder.encode(text)

export function createAesGcm(subtle: SubtleCrypto, key: CryptoKey): SessionCipher {
  async function crypt(operation: 'encrypt' | 'decrypt', iv: Bytes, data: Bytes, aad: string) {
    if (iv.length !== IV_BYTES) return invalidCryptoResponse()
    try {
      const params = { name: 'AES-GCM', iv, additionalData: utf8Encode(aad), tagLength: 128 }
      return ok(new Uint8Array(await subtle[operation](params, key, data)))
    } catch {
      return invalidCryptoResponse()
    }
  }

  return {
    encrypt: (iv, plaintext, aad) => crypt('encrypt', iv, plaintext, aad),
    decrypt: (iv, ciphertext, aad) => crypt('decrypt', iv, ciphertext, aad)
  }
}

const ecdh = { name: 'ECDH', namedCurve: 'P-256' }
const aes = { name: 'AES-GCM', length: 256 }

export const webCrypto: CryptoPort = {
  randomBytes,
  utf8Encode,
  utf8Decode: (bytes) => decoder.decode(bytes),
  async importVerifier(spki) {
    const { subtle } = globalThis.crypto
    const key = await subtle.importKey('spki', spki, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    // WebCrypto uses the same P1363 r||s signature format as the backend.
    return (signature, transcript) =>
      subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, signature, utf8Encode(transcript))
  },
  async createExchange() {
    const { subtle } = globalThis.crypto
    const pair = await subtle.generateKey(ecdh, false, ['deriveBits'])
    const publicKey = new Uint8Array(await subtle.exportKey('raw', pair.publicKey))
    return {
      publicKey,
      async deriveCipher(peer, salt, info) {
        const peerKey = await subtle.importKey('raw', peer, ecdh, false, [])
        const shared = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: peerKey }, pair.privateKey, 256))
        try {
          const base = await subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey'])
          const hkdf = { name: 'HKDF', hash: 'SHA-256', salt, info: utf8Encode(info) }
          const key = await subtle.deriveKey(hkdf, base, aes, false, ['encrypt', 'decrypt'])
          return createAesGcm(subtle, key)
        } finally {
          shared.fill(0)
        }
      }
    }
  }
}
