import Taro from '@tarojs/taro'
import type { HttpPort, HttpResponse } from '@/services/ports'
import { err, ok } from '@/utils/result'
import { createLogger } from './logger'

const log = createLogger('http')

const lowerKeys = (h: Record<string, unknown>): Record<string, string> =>
  Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), String(v)]))

const errMsgOf = (e: unknown): string =>
  typeof e === 'object' && e !== null && 'errMsg' in e ? String(e.errMsg) : String(e)

export function createTaroHttp(baseUrl: string, timeoutMs: number): HttpPort {
  return {
    async send(req) {
      try {
        const res = await Taro.request<string>({
          url: `${baseUrl}${req.path}`,
          method: req.method,
          header: req.headers,
          data: req.body,
          timeout: timeoutMs,
          credentials: 'include',
          // 取原始文本：E2E 解密需要未经解析的响应体
          dataType: 'text',
          responseType: 'text'
        })
        const response: HttpResponse = {
          status: res.statusCode,
          headers: lowerKeys(res.header ?? {}),
          body: typeof res.data === 'string' ? res.data : JSON.stringify(res.data)
        }
        return ok(response)
      } catch (e) {
        const timeout = errMsgOf(e).includes('timeout')
        log.warn('请求失败', { method: req.method, timeout })
        return timeout ? err('timeout', '请求超时，请稍后重试') : err('network', '网络连接失败，请检查网络后重试')
      }
    }
  }
}
