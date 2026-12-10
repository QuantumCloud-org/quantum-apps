import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { concatBytes, fromBase64, fromBase64Url, fromHex, toBase64, toBase64Url, toHex, uuidV4 } from '@/utils/encoding'

const bytes = (...n: number[]) => Uint8Array.from(n)

describe('encoding', () => {
  test('base64 与 Node Buffer 结果一致（0~40 字节全长度）', () => {
    for (let len = 0; len <= 40; len++) {
      const b = Uint8Array.from({ length: len }, (_, i) => (i * 37 + len) & 0xff)
      const expected = Buffer.from(b).toString('base64')
      assert.equal(toBase64(b), expected)
      assert.deepEqual(fromBase64(expected), b)
    }
  })

  test('base64url 无填充，与 Node base64url 一致', () => {
    const b = bytes(0xfb, 0xff, 0xbf, 0x01)
    assert.equal(toBase64Url(b), Buffer.from(b).toString('base64url'))
    assert.deepEqual(fromBase64Url(toBase64Url(b)), b)
  })

  test('非规范 base64 返回 null', () => {
    assert.equal(fromBase64('QQ'), null, '缺填充')
    assert.equal(fromBase64('QR=='), null, '末尾比特非零')
    assert.equal(fromBase64('Q$=='), null, '非法字符')
    assert.equal(fromBase64('-_8='), null, 'url 字母表')
  })

  test('hex 往返', () => {
    assert.deepEqual(fromHex(toHex(bytes(0, 15, 255))), bytes(0, 15, 255))
    assert.equal(fromHex('abc'), null)
    assert.equal(fromHex('zz'), null)
  })

  test('concatBytes 拼接', () => {
    assert.deepEqual(concatBytes(bytes(1), bytes(), bytes(2, 3)), bytes(1, 2, 3))
  })

  test('uuidV4 格式与版本位', () => {
    const id = uuidV4(new Uint8Array(16).fill(0xff))
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    assert.throws(() => uuidV4(new Uint8Array(8)))
  })
})
