import type { z } from 'zod'
import { err, ok, type Result } from './result'

/** 解析 JSON 文本；失败返回 invalid_response，不抛异常 */
export function parseJson(text: string): Result<unknown> {
  try {
    return ok(JSON.parse(text) as unknown)
  } catch {
    return err('invalid_response', '数据格式异常，请稍后重试')
  }
}

/**
 * 用 zod schema 校验外部数据（信任边界）。
 * 后端约定：Long 以字符串返回、时间为 "YYYY-MM-DD HH:mm:ss" 字符串、null 字段省略——schema 按此书写。
 */
export function decode<S extends z.ZodType>(schema: S, value: unknown): Result<z.infer<S>> {
  const parsed = schema.safeParse(value)
  if (parsed.success) return ok(parsed.data)
  return err('invalid_response', '数据格式异常，请稍后重试')
}

/** 序列化请求体；undefined 字段被省略，与后端忽略 null/缺省字段的约定一致 */
export function stringifyJson(value: unknown): string {
  return JSON.stringify(value)
}
