/** 日志脱敏：日志里不能出现密码、令牌、证件号、手机号等。只做展示用深拷贝，不修改原对象 */

export const REDACTED = '***'

/** 键名（小写、去掉 _ 和 -）包含以下任一片段即视为敏感 */
const SENSITIVE_FRAGMENTS = [
  'password',
  'passwd',
  'pwd',
  'token',
  'secret',
  'authorization',
  'cookie',
  'idcard',
  'idno',
  'phone',
  'mobile',
  'captcha'
]

const normalizeKey = (key: string): string => key.toLowerCase().replace(/[_-]/g, '')

export const isSensitiveKey = (key: string): boolean => {
  const k = normalizeKey(key)
  return SENSITIVE_FRAGMENTS.some((f) => k.includes(f))
}

/** 不展开的特殊对象：转成可读且不含敏感内容的形式 */
function special(value: object): unknown {
  if (value instanceof Error) return { name: value.name, message: value.message }
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString()
  if (ArrayBuffer.isView(value)) return `[bytes ${value.byteLength}]`
  return undefined
}

function walkEntries(entries: Iterable<[unknown, unknown]>, seen: WeakSet<object>): Record<string, unknown> {
  // fromEntries 定义自有属性，键为 __proto__ 时也不会改写原型
  return Object.fromEntries(
    Array.from(entries, ([k, v]) => {
      const key = String(k)
      return [key, isSensitiveKey(key) ? REDACTED : walk(v, seen)]
    })
  )
}

function walk(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value !== 'object' || value === null) return value
  const converted = special(value)
  if (converted !== undefined) return converted
  if (seen.has(value)) return '[Circular]'
  seen.add(value)
  if (Array.isArray(value)) return value.map((v) => walk(v, seen))
  if (value instanceof Set) return [...value].map((v) => walk(v, seen))
  if (value instanceof Map) return walkEntries(value.entries(), seen)
  // 普通对象、无原型对象、类实例：一律按自有可枚举属性展开
  return walkEntries(Object.entries(value), seen)
}

export const redact = (value: unknown): unknown => walk(value, new WeakSet())
