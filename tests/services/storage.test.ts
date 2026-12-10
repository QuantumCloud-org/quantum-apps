import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { z } from 'zod'
import type { KeyValueStore } from '@/services/ports'
import { fromSyncStorage, persisted } from '@/services/storage'

function memoryStore(init: Record<string, string> = {}): KeyValueStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(init))
  return {
    data,
    get: async (k) => data.get(k) ?? null,
    set: async (k, v) => void data.set(k, v),
    remove: async (k) => void data.delete(k)
  }
}

const schema = z.object({ theme: z.enum(['light', 'dark']), fontScale: z.number() })

describe('storage', () => {
  test('写入后能读回同样的值；clear 后为 null', async () => {
    const kv = memoryStore()
    const item = persisted(kv, 'prefs', schema)
    assert.equal(await item.read(), null)
    await item.write({ theme: 'dark', fontScale: 1.2 })
    assert.deepEqual(await item.read(), { theme: 'dark', fontScale: 1.2 })
    await item.clear()
    assert.equal(await item.read(), null)
  })

  test('损坏的 JSON → null，并删除该项', async () => {
    const kv = memoryStore({ prefs: '{broken' })
    assert.equal(await persisted(kv, 'prefs', schema).read(), null)
    assert.equal(kv.data.has('prefs'), false)
  })

  test('结构不符 → null，并删除该项；其他键不受影响', async () => {
    const kv = memoryStore({ prefs: '{"theme":"blue","fontScale":1}', other: 'x' })
    assert.equal(await persisted(kv, 'prefs', schema).read(), null)
    assert.equal(kv.data.has('prefs'), false)
    assert.equal(kv.data.get('other'), 'x')
  })

  test('fromSyncStorage（H5 localStorage）：原始值损坏时读到 null 且该项被删除', async () => {
    const raw = new Map<string, string>([
      ['prefs', '{broken'],
      ['empty', '']
    ])
    const kv = fromSyncStorage({
      getItem: (k) => raw.get(k) ?? null,
      setItem: (k, v) => void raw.set(k, v),
      removeItem: (k) => void raw.delete(k)
    })
    assert.equal(await persisted(kv, 'prefs', schema).read(), null)
    assert.equal(raw.has('prefs'), false)
    assert.equal(await persisted(kv, 'empty', schema).read(), null)
    assert.equal(raw.has('empty'), false, '空串也是坏数据')
    await persisted(kv, 'prefs', schema).write({ theme: 'light', fontScale: 1 })
    assert.equal(raw.get('prefs'), '{"theme":"light","fontScale":1}')
  })
})
