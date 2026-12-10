import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { REDACTED, redact } from '@/utils/redact'

describe('redact', () => {
  test('任意深度的敏感键被替换，且不修改原对象', () => {
    const input = {
      username: 'admin',
      password: 'fake-pass',
      headers: { Authorization: 'Bearer x', Cookie: 'a=b', 'X-Trace-Id': 't1' },
      list: [{ access_token: 't', refreshToken: 'r', id_card: '1', userPhone: '138', mobile: '139', name: 'n' }]
    }
    const snapshot = structuredClone(input)
    assert.deepEqual(redact(input), {
      username: 'admin',
      password: REDACTED,
      headers: { Authorization: REDACTED, Cookie: REDACTED, 'X-Trace-Id': 't1' },
      list: [
        {
          access_token: REDACTED,
          refreshToken: REDACTED,
          id_card: REDACTED,
          userPhone: REDACTED,
          mobile: REDACTED,
          name: 'n'
        }
      ]
    })
    assert.deepEqual(input, snapshot)
  })

  test('Error 去掉堆栈，循环引用不死循环', () => {
    const e = new TypeError('boom')
    assert.deepEqual(redact({ e }), { e: { name: 'TypeError', message: 'boom' } })
    const loop: Record<string, unknown> = { a: 1 }
    loop.self = loop
    assert.deepEqual(redact(loop), { a: 1, self: '[Circular]' })
  })

  test('无原型对象、类实例、Map 里的敏感字段同样脱敏', () => {
    const bare = Object.assign(Object.create(null) as Record<string, unknown>, { password: 'test-fake-password', a: 1 })
    class Credentials {
      constructor(
        public username: string,
        public password: string
      ) {}
    }
    assert.deepEqual(redact(bare), { password: REDACTED, a: 1 })
    assert.deepEqual(redact(new Credentials('admin', 'test-fake-password')), { username: 'admin', password: REDACTED })
    assert.deepEqual(
      redact(
        new Map<string, unknown>([
          ['token', 't'],
          ['id', 1]
        ])
      ),
      { token: REDACTED, id: 1 }
    )
    assert.equal(redact(new Date(0)), '1970-01-01T00:00:00.000Z')
    assert.equal(redact(new Uint8Array(3)), '[bytes 3]')
    const viaJson = redact(JSON.parse('{"__proto__":{"password":"p"}}')) as object
    assert.equal(Object.getPrototypeOf(viaJson), Object.prototype, '__proto__ 键不改写原型')
    assert.deepEqual(Object.entries(viaJson), [['__proto__', { password: REDACTED }]])
  })

  test('原始值原样返回', () => {
    assert.equal(redact('text'), 'text')
    assert.equal(redact(null), null)
    assert.equal(redact(3), 3)
  })
})
