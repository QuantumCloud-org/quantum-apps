import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { formatDateTime, formatRelative, parseServerDateTime, toServerDateTime } from '@/utils/date'

describe('date', () => {
  test('后端时间按北京时间解析为绝对时刻', () => {
    const d = parseServerDateTime('2026-12-09 15:30:00')
    assert.equal(d?.toISOString(), '2026-12-09T07:30:00.000Z')
  })

  test('格式不符返回 null（严格模式）', () => {
    assert.equal(parseServerDateTime('2026/12/09 15:30'), null)
    assert.equal(parseServerDateTime('2026-13-40 99:00:00'), null)
  })

  test('往返一致', () => {
    const text = '2026-01-31 23:59:59'
    const d = parseServerDateTime(text)
    assert.ok(d)
    assert.equal(toServerDateTime(d), text)
  })

  test('展示按北京时间，不受设备时区影响', () => {
    assert.equal(formatDateTime(new Date('2026-12-09T16:30:00Z')), '2026-12-10 00:30')
  })

  test('相对时间为中文', () => {
    const now = new Date('2026-12-09T08:00:00Z')
    assert.equal(formatRelative(new Date('2026-12-09T07:57:00Z'), now), '3 分钟前')
  })
})
