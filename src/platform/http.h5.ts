import type { HttpPort } from '@/services/ports'
import { err, ok } from '@/utils/result'
import { createLogger } from './logger'

const log = createLogger('http')

export function createHttp(baseUrl: string, timeoutMs: number): HttpPort {
  return {
    async send({ path, method, headers, body }) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      try {
        const res = await fetch(`${baseUrl}${path}`, {
          method,
          headers,
          body,
          credentials: 'include',
          signal: controller.signal
        })
        return ok({
          status: res.status,
          headers: Object.fromEntries(res.headers.entries()),
          body: await res.text()
        })
      } catch {
        const timeout = controller.signal.aborted
        log.warn('请求失败', { method, timeout })
        return timeout ? err('timeout', '请求超时，请稍后重试') : err('network', '网络连接失败，请检查网络后重试')
      } finally {
        clearTimeout(timer)
      }
    }
  }
}
