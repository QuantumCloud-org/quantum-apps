import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { isCreditCode, isEmail, isIdCard, isMobilePhone } from '@/utils/validators'

describe('validators', () => {
  test('手机号', () => {
    assert.equal(isMobilePhone('13800138000'), true)
    assert.equal(isMobilePhone('19912345678'), true)
    assert.equal(isMobilePhone('12800138000'), false)
    assert.equal(isMobilePhone('1380013800'), false)
    assert.equal(isMobilePhone('138001380001'), false)
  })

  test('邮箱', () => {
    assert.equal(isEmail('a.b@gov.cn'), true)
    assert.equal(isEmail('a@b'), false)
    assert.equal(isEmail('a b@c.cn'), false)
  })

  test('身份证：校验位、出生日期、X 大小写', () => {
    // GB 11643 标准示例号
    assert.equal(isIdCard('11010519491231002X'), true)
    assert.equal(isIdCard('11010519491231002x'), true)
    assert.equal(isIdCard('440524188001010014'), false, '1880 年早于 1900')
    assert.equal(isIdCard('110105194912310021'), false, '校验位错误')
    assert.equal(isIdCard('110105194902300028'), false, '2 月 30 日')
    assert.equal(isIdCard('11010519491231002'), false, '17 位')
  })

  test('统一社会信用代码：校验位', () => {
    assert.equal(isCreditCode('91350100M000100Y43'), true)
    assert.equal(isCreditCode('91350100M000100Y44'), false, '校验位错误')
    assert.equal(isCreditCode('91350100I000100Y43'), false, '含非法字符 I')
    assert.equal(isCreditCode('9135010'), false)
  })
})
