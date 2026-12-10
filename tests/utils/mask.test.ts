import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { maskEmail, maskIdCard, maskMiddle, maskName, maskPhone } from '@/utils/mask'

describe('mask', () => {
  test('手机号与身份证', () => {
    assert.equal(maskPhone('13800138000'), '138****8000')
    assert.equal(maskIdCard('11010519491231002X'), '110***********002X')
  })

  test('姓名', () => {
    assert.equal(maskName('张三'), '张*')
    assert.equal(maskName('欧阳娜娜'), '欧**娜')
    assert.equal(maskName('李'), '李')
    assert.equal(maskName(''), '')
  })

  test('邮箱', () => {
    assert.equal(maskEmail('zhangsan@gov.cn'), 'z***@gov.cn')
    assert.equal(maskEmail('bad'), '***')
  })

  test('短输入整体打码，不抛异常', () => {
    assert.equal(maskPhone('123'), '***')
    assert.equal(maskMiddle('', 3, 4), '')
  })
})
