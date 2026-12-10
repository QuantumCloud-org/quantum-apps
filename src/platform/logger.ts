import { appEnv } from '@/config/env'
import { redact } from '@/utils/redact'

type Level = 'debug' | 'info' | 'warn' | 'error'
const LEVELS: readonly Level[] = ['debug', 'info', 'warn', 'error']
/** 生产只输出 warn 以上；构建时 terser 也会删掉 console.log / info / debug */
const MIN_LEVEL = LEVELS.indexOf(appEnv.mode === 'production' ? 'warn' : 'debug')

function write(level: Level, scope: string, message: string, context?: unknown): void {
  if (LEVELS.indexOf(level) < MIN_LEVEL) return
  const line = `[${scope}] ${message}`
  // 唯一允许直接用 console 的地方：上下文一律先脱敏
  // eslint-disable-next-line no-console
  if (context === undefined) console[level](line)
  // eslint-disable-next-line no-console
  else console[level](line, redact(context))
}

export interface Logger {
  debug(message: string, context?: unknown): void
  info(message: string, context?: unknown): void
  warn(message: string, context?: unknown): void
  error(message: string, context?: unknown): void
}

/** 按模块取日志器：createLogger('http').warn('超时', { path }) */
export function createLogger(scope: string): Logger {
  return {
    debug: (m, c) => write('debug', scope, m, c),
    info: (m, c) => write('info', scope, m, c),
    warn: (m, c) => write('warn', scope, m, c),
    error: (m, c) => write('error', scope, m, c)
  }
}
