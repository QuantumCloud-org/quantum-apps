export type AppErrorCode =
  | 'network'
  | 'timeout'
  | 'invalid_response'
  | 'unauthenticated'
  | 'forbidden'
  | 'password_change_required'
  | 'conflict'
  | 'rate_limited'
  | 'server'
  | 'business'

export interface AppError {
  code: AppErrorCode
  message: string
  bizCode?: number
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: AppError }

export const ok = <T>(value: T): Result<T> => ({ ok: true, value })

export const err = <T = never>(code: AppErrorCode, message: string, bizCode?: number): Result<T> => ({
  ok: false,
  error: bizCode === undefined ? { code, message } : { code, message, bizCode }
})
