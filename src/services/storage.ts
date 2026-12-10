import type { z } from 'zod'
import { decode, parseJson, stringifyJson } from '@/utils/json'
import type { KeyValueStore } from './ports'

/** 一个类型化的持久化项：JSON 序列化 + zod 校验 */
export interface PersistedItem<T> {
  /** 读取；不存在、JSON 损坏或结构不符时返回 null（后两种会顺带删除该项，避免反复读到坏数据） */
  read(): Promise<T | null>
  write(value: T): Promise<void>
  clear(): Promise<void>
}

export function persisted<S extends z.ZodType>(kv: KeyValueStore, key: string, schema: S): PersistedItem<z.infer<S>> {
  return {
    async read() {
      const raw = await kv.get(key)
      if (raw === null) return null
      const json = parseJson(raw)
      const value = json.ok ? decode(schema, json.value) : json
      if (value.ok) return value.value
      await kv.remove(key)
      return null
    },
    write: (value) => kv.set(key, stringifyJson(value)),
    clear: () => kv.remove(key)
  }
}

/** 同步键值存储（形同 Web Storage 的 localStorage） */
export interface SyncStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** 把同步存储包成 KeyValueStore：原样返回原始字符串，损坏数据交给 persisted 识别并删除 */
export const fromSyncStorage = (storage: SyncStorage): KeyValueStore => ({
  get: async (key) => storage.getItem(key),
  set: async (key, value) => storage.setItem(key, value),
  remove: async (key) => storage.removeItem(key)
})
