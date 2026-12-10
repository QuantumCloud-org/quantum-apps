import { z } from 'zod'
import { decode, parseJson, stringifyJson } from '@/utils/json'
import { err, type AppErrorCode, type Result } from '@/utils/result'
import { appendQuery, type QueryInput } from '@/utils/url'
import type { HttpMethod, HttpPort, HttpRequest, HttpResponse } from './ports'

export type Next = (req: HttpRequest) => Promise<Result<HttpResponse>>
export type Middleware = (req: HttpRequest, next: Next) => Promise<Result<HttpResponse>>

export const TRACE_HEADER = 'X-Trace-Id'
const SUCCESS_CODE = 200
const RETRYABLE: readonly AppErrorCode[] = ['network', 'timeout']

/** 后端 Result 带 @JsonInclude(NON_NULL)：失败或无返回值时 data / message 会被省略 */
const envelopeSchema = z.object({
  code: z.number().int(),
  message: z.string().optional(),
  data: z.unknown().optional()
})

export function responseBusinessCode(res: HttpResponse): number | undefined {
  const json = parseJson(res.body)
  const envelope = json.ok ? envelopeSchema.safeParse(json.value) : undefined
  return envelope?.success ? envelope.data.code : undefined
}

const CODE_BY_BIZ: Readonly<Record<number, AppErrorCode>> = {
  401: 'unauthenticated',
  403: 'forbidden',
  40301: 'password_change_required',
  409: 'conflict',
  429: 'rate_limited'
}

const DEFAULT_MESSAGES: Readonly<Record<AppErrorCode, string>> = {
  network: '网络连接失败，请检查网络后重试',
  timeout: '请求超时，请稍后重试',
  invalid_response: '数据格式异常，请稍后重试',
  unauthenticated: '登录已失效，请重新登录',
  forbidden: '没有权限执行此操作',
  password_change_required: '请先修改初始密码',
  conflict: '数据已变化，请刷新后重试',
  rate_limited: '操作过于频繁，请稍后再试',
  server: '服务繁忙，请稍后重试',
  business: '操作失败，请稍后重试'
}

const isServerError = (code: number) => code >= 500 && code <= 599
const codeFor = (bizCode: number): AppErrorCode =>
  CODE_BY_BIZ[bizCode] ?? (isServerError(bizCode) ? 'server' : 'business')

function failure<T>(bizCode: number, message?: string): Result<T> {
  const code = codeFor(bizCode)
  return err(code, message || DEFAULT_MESSAGES[code], bizCode)
}

const is2xx = (status: number) => status >= 200 && status < 300

function interpret<S extends z.ZodType>(res: HttpResponse, schema: S, envelope: boolean): Result<z.infer<S>> {
  const json = parseJson(res.body)
  if (!json.ok)
    return is2xx(res.status) ? err('invalid_response', DEFAULT_MESSAGES.invalid_response) : failure(res.status)
  if (!envelope) return is2xx(res.status) ? decode(schema, json.value) : failure(res.status)
  const env = envelopeSchema.safeParse(json.value)
  if (!env.success) {
    return is2xx(res.status) ? err('invalid_response', DEFAULT_MESSAGES.invalid_response) : failure(res.status)
  }
  if (env.data.code !== SUCCESS_CODE) return failure(env.data.code, env.data.message)
  return is2xx(res.status) ? decode(schema, env.data.data) : failure(res.status, env.data.message)
}

export interface RequestOptions<S extends z.ZodType> {
  method: HttpMethod
  path: string
  schema: S
  query?: QueryInput
  body?: unknown
  headers?: Readonly<Record<string, string>>
  envelope?: boolean
}

export interface HttpClientDeps {
  transport: HttpPort
  /** 生成追踪 ID，须匹配后端 TraceFilter 的 [A-Za-z0-9-]{8,64} */
  newTraceId: () => string
  middlewares?: readonly Middleware[]
}

export interface HttpClient {
  request<S extends z.ZodType>(opts: RequestOptions<S>): Promise<Result<z.infer<S>>>
}

export function createHttpClient({ transport, newTraceId, middlewares = [] }: HttpClientDeps): HttpClient {
  const pipeline = middlewares.reduceRight<Next>(
    (next, mw) => (req) => mw(req, next),
    (req) => transport.send(req)
  )

  return {
    async request({ method, path, schema, query, body, headers, envelope = true }) {
      const req: HttpRequest = {
        method,
        path: query ? appendQuery(path, query) : path,
        headers: {
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...headers,
          [TRACE_HEADER]: newTraceId()
        },
        ...(body === undefined ? {} : { body: stringifyJson(body) })
      }
      let res = await pipeline(req)
      // 只有幂等的 GET 重试；整条管道重跑，E2E 中间件会生成新 nonce，不会被判重放
      if (!res.ok && method === 'GET' && RETRYABLE.includes(res.error.code)) res = await pipeline(req)
      return res.ok ? interpret(res.value, schema, envelope) : res
    }
  }
}
