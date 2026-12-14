import { fromBase64, toBase64 } from '@/utils/encoding'
import { decode, parseJson, stringifyJson } from '@/utils/json'
import { err, ok, type Result } from '@/utils/result'
import { DEVICE_HEADER } from './device-id'
import { invalidCryptoResponse, IV_BYTES, NONCE_BYTES, requestAad, responseAad } from './e2e-primitives'
import type * as E2eSchemas from './e2e-schemas'
import type { E2eSession, E2eSessionKey } from './e2e-session'
import { responseBusinessCode, type Middleware, type Next } from './http-client'
import type { Clock, CryptoPort, HttpRequest, HttpResponse } from './ports'

const PLAINTEXT = new Set(['/crypto/handshake', '/crypto/server-key', '/auth/captcha'])
const KEY_EXPIRED = 40011
const CRYPTO_ERRORS = new Map([
  [40010, '加密校验失败'],
  [KEY_EXPIRED, '加密会话已过期'],
  [40012, '请求必须加密'],
  [40013, '重复请求'],
  [413, '请求内容过大']
])

interface E2eTransportOptions {
  loadSchemas: () => Promise<typeof E2eSchemas>
  session: E2eSession
  crypto: CryptoPort
  now: Clock
}

/** 与浏览器发送的 URI 对齐，拒绝可能被浏览器或后端重写的路径。 */
function wirePath(target: string): string | null {
  const at = target.indexOf('?')
  const pathname = at === -1 ? target : target.slice(0, at)
  const query = at === -1 ? '' : target.slice(at + 1)
  if (!/^\/[A-Za-z0-9._~!$&'()*+,=:@%/-]*$/.test(pathname)) return null
  if (/\/\/|\/(?:\.|\.\.)(?:\/|$)|%2e|%2f|%5c/i.test(pathname)) return null
  if (/[\s"#<>\u0080-\uffff]/.test(query)) return null
  return query ? `${pathname}?${query.replace(/'/g, '%27')}` : pathname
}

async function sealRequest(req: HttpRequest, current: E2eSessionKey, options: E2eTransportOptions) {
  const ts = String(options.now())
  const iv = options.crypto.randomBytes(IV_BYTES)
  const nonce = toBase64(options.crypto.randomBytes(NONCE_BYTES))
  const aad = requestAad({ method: req.method, path: req.path, ts, nonce, kid: current.kid })
  const ciphertext = await current.cipher.encrypt(iv, options.crypto.utf8Encode(req.body ?? ''), aad)
  if (!ciphertext.ok) return ciphertext

  const ct = toBase64(ciphertext.value)
  const headers: Record<string, string> = {
    ...Object.fromEntries(
      Object.entries(req.headers).filter(
        ([name]) => !/^x-(e2e-|device-id$)/i.test(name) && (req.body === undefined || !/^content-type$/i.test(name))
      )
    ),
    [DEVICE_HEADER]: current.deviceId,
    'X-E2E-Kid': current.kid,
    'X-E2E-Ts': ts,
    'X-E2E-Nonce': nonce,
    'X-E2E-Iv': toBase64(iv)
  }
  if (req.body === undefined) {
    headers['X-E2E-Ct'] = ct
    return ok({ nonce, request: { ...req, headers } })
  }
  headers['Content-Type'] = 'application/json'
  return ok({ nonce, request: { ...req, body: stringifyJson({ ct }), headers } })
}

async function openResponse(
  res: HttpResponse,
  current: E2eSessionKey,
  nonce: string,
  { crypto, loadSchemas }: E2eTransportOptions
): Promise<Result<HttpResponse>> {
  const json = parseJson(res.body)
  if (!json.ok) return invalidCryptoResponse()
  const { encryptedResponseSchema } = await loadSchemas()
  const envelope = decode(encryptedResponseSchema, json.value)
  if (!envelope.ok) return invalidCryptoResponse()
  const iv = fromBase64(envelope.value.iv)
  const ct = fromBase64(envelope.value.ct)
  if (!iv || !ct) return invalidCryptoResponse()
  const plaintext = await current.cipher.decrypt(iv, ct, responseAad(nonce))
  return plaintext.ok ? ok({ ...res, body: crypto.utf8Decode(plaintext.value) }) : plaintext
}

function rejectionCode(res: HttpResponse): number | undefined {
  const code = responseBusinessCode(res)
  if (res.status === 400 && code !== undefined && code !== 413) return code
  return res.status === 413 && code === 413 ? code : undefined
}

export function createE2eMiddleware(options: E2eTransportOptions): Middleware {
  async function send(req: HttpRequest, next: Next, retried: boolean): Promise<Result<HttpResponse>> {
    const current = await options.session.acquire()
    if (!current.ok) return current
    const sealed = await sealRequest(req, current.value, options).catch(invalidCryptoResponse)
    if (!sealed.ok) return sealed
    const result = await next(sealed.value.request)
    if (!result.ok) return result

    const res = result.value
    if (res.headers['x-e2e'] === '1')
      return openResponse(res, current.value, sealed.value.nonce, options).catch(invalidCryptoResponse)
    const code = rejectionCode(res)
    if (code === KEY_EXPIRED) {
      options.session.invalidate(current.value)
      if (!retried) return send(req, next, true)
    }
    const message = code === undefined ? undefined : CRYPTO_ERRORS.get(code)
    return message ? err('business', message, code) : invalidCryptoResponse()
  }

  return (req, next) => {
    const path = wirePath(req.path)
    if (!path) return Promise.resolve(err('business', '请求路径无效'))
    const wire = { ...req, path }
    return PLAINTEXT.has(path.split('?', 1)[0]) ? next(wire) : send(wire, next, false)
  }
}
