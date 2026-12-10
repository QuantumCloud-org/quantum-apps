import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { z } from 'zod'
import { decode, parseJson } from '@/utils/json'

describe('json', () => {
  test('parseJson 非法文本返回 invalid_response', () => {
    const r = parseJson('{bad')
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.error.code, 'invalid_response')
  })

  test('decode 按 schema 校验：Long 以字符串返回', () => {
    const schema = z.object({ id: z.string(), name: z.string() })
    assert.deepEqual(decode(schema, { id: '1', name: 'a' }), { ok: true, value: { id: '1', name: 'a' } })
    assert.equal(decode(schema, { id: 1, name: 'a' }).ok, false)
  })
})
