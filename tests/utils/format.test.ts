import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { formatAmount, formatFileSize } from '@/utils/format'

describe('format', () => {
  test('金额四舍五入与千分位', () => {
    assert.equal(formatAmount('1234.565'), '1,234.57')
    assert.equal(formatAmount('1.005'), '1.01', '字符串运算无浮点误差')
    assert.equal(formatAmount('999.995'), '1,000.00', '进位跨整数位')
    assert.equal(formatAmount('1234567'), '1,234,567.00')
    assert.equal(formatAmount('-1234.5'), '-1,234.50')
    assert.equal(formatAmount('-0.001'), '0.00', '舍入为零时不带负号')
    assert.equal(formatAmount('0012.3'), '12.30')
    assert.equal(formatAmount(12.5, 0), '13')
  })

  test('number 输入（含科学计数法）', () => {
    assert.equal(formatAmount(1234.5), '1,234.50')
    assert.equal(formatAmount(1e-7), '0.00')
    assert.equal(formatAmount(Number.NaN), null)
  })

  test('非法金额返回 null', () => {
    assert.equal(formatAmount('abc'), null)
    assert.equal(formatAmount('1.2.3'), null)
    assert.equal(formatAmount(''), null)
  })

  test('文件大小', () => {
    assert.equal(formatFileSize(0), '0 B')
    assert.equal(formatFileSize(1023), '1023 B')
    assert.equal(formatFileSize(1536), '1.5 KB')
    assert.equal(formatFileSize(1024 * 1024), '1 MB')
    assert.equal(formatFileSize(3.25 * 1024 ** 3), '3.3 GB')
    assert.throws(() => formatFileSize(-1), RangeError)
  })
})
