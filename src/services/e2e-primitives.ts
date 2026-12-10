import { fromBase64 } from '@/utils/encoding'
import { err } from '@/utils/result'

export const E2E_VERSION = 1
export const E2E_PROTOCOL = 'quantum-e2e-v1'
export const NONCE_BYTES = 16
export const IV_BYTES = 12

interface RequestAadFields {
  method: string
  path: string
  ts: string
  nonce: string
  kid: string
}

export const requestAad = ({ method, path, ts, nonce, kid }: RequestAadFields): string =>
  [method, path, ts, nonce, kid].join('\n')

export const responseAad = (nonce: string): string => `resp\n${nonce}`

export const invalidCryptoResponse = () => err('invalid_response', '加密通信校验失败，请稍后重试')

export function decodeExact(text: string, length: number) {
  const bytes = fromBase64(text)
  return bytes?.length === length ? bytes : null
}
