export type QueryValue = string | number | boolean | null | undefined
export type QueryInput = Record<string, QueryValue | readonly QueryValue[]>
export type ParsedQuery = Record<string, string | string[]>

/** 构造 query（不含 ?）：跳过 undefined / null，数组展开为同名多值，键值均做 URI 编码 */
export function buildQuery(params: QueryInput): string {
  const pairs: string[] = []
  for (const [key, raw] of Object.entries(params)) {
    const values = Array.isArray(raw) ? raw : [raw]
    for (const v of values) {
      if (v === undefined || v === null) continue
      pairs.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`)
    }
  }
  return pairs.join('&')
}

const decodePart = (s: string): string => decodeURIComponent(s.replace(/\+/g, ' '))

/**
 * 解析 query（可带前导 ?）：同名多值合并为数组，'+' 视为空格。
 * 非法百分号编码会抛 URIError——外部链接请在信任边界处捕获。
 */
export function parseQuery(query: string): ParsedQuery {
  // 先用 Map 累积再转对象：避免 constructor / __proto__ 这类键命中原型链或改写原型
  const acc = new Map<string, string | string[]>()
  for (const pair of query.replace(/^\?/, '').split('&')) {
    if (!pair) continue
    const eq = pair.indexOf('=')
    const key = decodePart(eq < 0 ? pair : pair.slice(0, eq))
    const value = eq < 0 ? '' : decodePart(pair.slice(eq + 1))
    const prev = acc.get(key)
    if (prev === undefined) acc.set(key, value)
    else acc.set(key, Array.isArray(prev) ? [...prev, value] : [prev, value])
  }
  return Object.fromEntries(acc)
}

/** 给 url 追加参数，保留已有 query 与 #hash；无有效参数时原样返回 */
export function appendQuery(url: string, params: QueryInput): string {
  const query = buildQuery(params)
  if (!query) return url
  const hashAt = url.indexOf('#')
  const base = hashAt < 0 ? url : url.slice(0, hashAt)
  const hash = hashAt < 0 ? '' : url.slice(hashAt)
  const sep = !base.includes('?') ? '?' : base.endsWith('?') || base.endsWith('&') ? '' : '&'
  return `${base}${sep}${query}${hash}`
}
