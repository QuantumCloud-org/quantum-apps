const STD = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const URL_SAFE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

function encode(bytes: Uint8Array, alphabet: string, pad: boolean): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    const chars = [(n >> 18) & 63, (n >> 12) & 63, (n >> 6) & 63, n & 63].map((v) => alphabet[v])
    const valid = Math.min(bytes.length - i, 3) + 1
    out += chars.slice(0, valid).join('') + (pad ? '='.repeat(4 - valid) : '')
  }
  return out
}

function decode(text: string, alphabet: string, padded: boolean): Uint8Array<ArrayBuffer> | null {
  if (padded && text.length % 4 !== 0) return null
  const body = padded ? text.replace(/={1,2}$/, '') : text
  if (body.length % 4 === 1) return null
  const out = new Uint8Array(Math.floor((body.length * 6) / 8))
  let bits = 0
  let acc = 0
  let pos = 0
  for (const character of body) {
    const value = alphabet.indexOf(character)
    if (value < 0) return null
    acc = (acc << 6) | value
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out[pos++] = (acc >> bits) & 0xff
    }
  }
  // 规范形式：末尾未用到的比特必须为 0，否则同一字节串会有多种编码（后端会拒绝）
  if (bits > 0 && (acc & ((1 << bits) - 1)) !== 0) return null
  return out
}

export const toBase64 = (bytes: Uint8Array): string => encode(bytes, STD, true)
export const fromBase64 = (text: string) => decode(text, STD, true)

export const toBase64Url = (bytes: Uint8Array): string => encode(bytes, URL_SAFE, false)
export const fromBase64Url = (text: string) => decode(text, URL_SAFE, false)

export const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

export function fromHex(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) return null
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const p of parts) {
    out.set(p, offset)
    offset += p.length
  }
  return out
}

/** 由 16 个随机字节生成 RFC 4122 v4 UUID；随机源由调用方（platform/random）提供 */
export function uuidV4(random16: Uint8Array): string {
  if (random16.length !== 16) throw new Error('uuidV4 需要 16 个随机字节')
  const b = Uint8Array.from(random16)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = toHex(b)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
