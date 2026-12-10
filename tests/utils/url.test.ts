import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { appendQuery, buildQuery, parseQuery } from '@/utils/url'

describe('url', () => {
  test('buildQuery 跳过 null / undefined，编码中文与特殊字符，数组展开', () => {
    assert.equal(
      buildQuery({ q: '政务 服务&a=b', page: 1, on: true, skip: undefined, nil: null, ids: ['1', '2'] }),
      'q=%E6%94%BF%E5%8A%A1%20%E6%9C%8D%E5%8A%A1%26a%3Db&page=1&on=true&ids=1&ids=2'
    )
    assert.equal(buildQuery({}), '')
  })

  test('parseQuery 能还原 buildQuery 的结果', () => {
    const input = { q: '政务 服务&a=b', ids: ['1', '2'], empty: '' }
    assert.deepEqual(parseQuery(`?${buildQuery(input)}`), input)
  })

  test('parseQuery 对原型同名键（constructor、__proto__）也能还原为自有键', () => {
    const parsed = parseQuery('constructor=x&__proto__=y&toString=z')
    assert.equal(Object.getPrototypeOf(parsed), Object.prototype)
    assert.deepEqual(Object.entries(parsed), [
      ['constructor', 'x'],
      ['__proto__', 'y'],
      ['toString', 'z']
    ])
  })

  test('parseQuery 处理 + 号、无值键与空段', () => {
    assert.deepEqual(parseQuery('a=1+2&flag&&b=%2B'), { a: '1 2', flag: '', b: '+' })
    assert.throws(() => parseQuery('a=%E4'), URIError)
  })

  test('appendQuery 保留已有参数和 hash', () => {
    assert.equal(appendQuery('/p', { a: 1 }), '/p?a=1')
    assert.equal(appendQuery('/p?x=1', { a: 1 }), '/p?x=1&a=1')
    assert.equal(appendQuery('/p?', { a: 1 }), '/p?a=1')
    assert.equal(appendQuery('/p#/home?z=9', { a: 1 }), '/p?a=1#/home?z=9')
    assert.equal(appendQuery('/p', { a: undefined }), '/p')
  })
})
