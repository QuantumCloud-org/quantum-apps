import type { AppError, Result } from '@/utils/result'

const messages = {
  cancelled: '操作已取消',
  'permission-denied': '未取得所需权限',
  unsupported: '当前设备不支持此操作',
  failed: '设备操作失败'
}

type DeviceErrorCode = keyof typeof messages
export type DeviceError = Omit<AppError, 'code'> & { code: DeviceErrorCode; cause?: unknown }
export type DeviceResult<T> = Extract<Result<T>, { ok: true }> | { ok: false; error: DeviceError }

export class DeviceFailure extends Error {
  constructor(
    readonly code: DeviceErrorCode,
    message = messages[code]
  ) {
    super(message)
  }
}

function failureCode(reason: unknown): DeviceErrorCode {
  const error = reason as { code?: unknown; name?: string; message?: string } | null | undefined
  const { code, name = '', message = typeof reason === 'string' ? reason : '' } = error ?? {}
  const tag = typeof code === 'string' ? `${code} ${name}` : name
  if (/\b(AbortError|OS-PLUG-BARC-0006)\b/.test(tag) || /\bcancell?ed\b/i.test(message)) return 'cancelled'
  const detail = `${tag} ${message}`
  if (
    code === 1 ||
    /\b(NotAllowedError|SecurityError|OS-PLUG-(BARC-0007|GLOC-00(03|08|09))|denied access)\b/i.test(detail)
  )
    return 'permission-denied'
  if (
    /\b(NotSupportedError|UNIMPLEMENTED|UNAVAILABLE|camera (?:not )?available|unable to resolve (?:camera|photo) activity)\b/i.test(
      detail
    )
  )
    return 'unsupported'
  return 'failed'
}

export async function deviceResult<T>(run: () => T | Promise<T>): Promise<DeviceResult<T>> {
  try {
    return { ok: true, value: await run() }
  } catch (cause) {
    const code = cause instanceof DeviceFailure ? cause.code : failureCode(cause)
    const message = cause instanceof DeviceFailure ? cause.message : messages[code]
    return { ok: false, error: { code, message, ...(code === 'failed' && { cause }) } }
  }
}

export async function authorize(check: Promise<string>, request: () => Promise<string>): Promise<void> {
  let state = await check
  if (state === 'prompt' || state === 'prompt-with-rationale') state = await request()
  if (state !== 'granted' && state !== 'limited') throw new DeviceFailure('permission-denied')
}
