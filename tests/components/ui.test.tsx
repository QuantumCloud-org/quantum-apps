import assert from 'node:assert/strict'
import test, { before } from 'node:test'
import { registerHooks } from 'node:module'
import React from 'react'
import type * as ButtonModule from '../../src/components/ui/button'
import type * as FieldModule from '../../src/components/ui/field'
import type * as ResultModule from '../../src/components/ui/result'
import type ChangePassword from '../../src/pages/change-password'
import type * as ChangePasswordHook from '../../src/pages/change-password/use-change-password'
import type Login from '../../src/pages/login'

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@tarojs/components') return { shortCircuit: true, url: 'test-ui:components' }
    if (specifier.endsWith('.scss')) return { shortCircuit: true, url: 'test-ui:style' }
    if (specifier === '@/components/route-guard') return { shortCircuit: true, url: 'test-ui:guard' }
    if (specifier === '@/config/env') return { shortCircuit: true, url: 'test-ui:env' }
    if (specifier === './use-login') return { shortCircuit: true, url: 'test-ui:login' }
    if (specifier === './use-change-password') return { shortCircuit: true, url: 'test-ui:password' }
    if (specifier === '@/hooks/use-async') return { shortCircuit: true, url: 'test-ui:async' }
    if (specifier === '@/hooks/use-auth') return { shortCircuit: true, url: 'test-ui:auth' }
    if (specifier === '@/platform') return { shortCircuit: true, url: 'test-ui:platform' }
    return next(specifier, context)
  },
  load(url, context, next) {
    const mocks: Record<string, string> = {
      'test-ui:components': `{Button:'button',Image:'img',Input:'input',Switch:'input',Text:'span',View:'div'}`,
      'test-ui:style': `{placeholder: 'field-placeholder'}`,
      'test-ui:guard': '{guardPage: (_, Page) => Page}',
      'test-ui:env': `{appEnv: {app: {name: '测试应用'}}}`,
      'test-ui:async': `{useAsync: (run) => ({run, state: {status: 'idle'}})}`,
      'test-ui:auth': `{useAuth: () => ({pwdResetRequired: false})}`,
      'test-ui:platform': `{auth: {changePassword: () => Promise.resolve({ok: false, error: {message: '测试接口错误'}})}}`,
      'test-ui:login': `{useLogin: () => ({values: {username: '', password: '', captchaCode: ''}, errors: {}})}`,
      'test-ui:password': `{useChangePassword: () => ({values: {oldPassword: '', newPassword: '', confirmation: ''}, errors: {}})}`
    }
    const mock = mocks[url]
    if (mock) return { shortCircuit: true, format: 'commonjs', source: `module.exports=${mock}` }
    return next(url, context)
  }
})
let Button: typeof ButtonModule.Button
let Field: typeof FieldModule.Field
let ResultView: typeof ResultModule.ResultView
let LoginPage: typeof Login
let ChangePasswordPage: typeof ChangePassword
let useChangePassword: typeof ChangePasswordHook.useChangePassword
before(async () => {
  ;({ Button } = await import('../../src/components/ui/button'))
  ;({ Field } = await import('../../src/components/ui/field'))
  ;({ ResultView } = await import('../../src/components/ui/result'))
  ;({ default: LoginPage } = await import('../../src/pages/login'))
  ;({ default: ChangePasswordPage } = await import('../../src/pages/change-password'))
  ;({ useChangePassword } = await import('../../src/pages/change-password/use-change-password'))
  hooks.deregister()
})

test('button suppresses clicks while loading or disabled', () => {
  let clicks = 0
  const onClick = () => clicks++
  for (const props of [{ loading: true }, { disabled: true }, {}]) {
    const control = Button({ ...props, onClick, children: '保存' })
    control.props.onClick?.()
  }
  assert.equal(clicks, 1)
})

test('field forwards its placeholder and connects its error text to the control', () => {
  const field = Field({
    id: 'account',
    label: '账号',
    value: '',
    placeholder: '请输入账号',
    onChange: () => undefined,
    error: '账号不能为空'
  })
  const [, controls, error] = field.props.children
  const [input] = controls.props.children
  assert.equal(input.type, 'input')
  assert.equal(input.props.placeholder, '请输入账号')
  assert.equal(input.props.placeholderClass, 'field-placeholder')
  assert.equal(input.props['aria-describedby'], error.props.id)
  assert.equal(error.props.children, '账号不能为空')
  assert.equal(error.props.role, 'alert')
})

test('password field uses a native password input without a custom toggle', () => {
  const field = Field({ id: 'password', label: '密码', value: '', password: true, onChange: () => undefined })
  const [, controls] = field.props.children
  const children = React.Children.toArray(controls.props.children)
  assert.equal(children.length, 1)
  const [input] = children
  assert.ok(React.isValidElement<{ password: boolean }>(input))
  assert.equal(input.type, 'input')
  assert.equal(input.props.password, true)
})

function fieldPlaceholders(children: React.ReactNode): Array<[string, string | undefined]> {
  return React.Children.toArray(children).flatMap((child) => {
    if (!React.isValidElement<React.PropsWithChildren<{ id: string; placeholder?: string }>>(child)) return []
    const { id, placeholder, children: nested } = child.props
    return child.type === Field ? [[id, placeholder]] : fieldPlaceholders(nested)
  })
}

test('login provides a placeholder for each input', () => {
  assert.deepEqual(fieldPlaceholders(LoginPage()), [
    ['login-account', '请输入账号'],
    ['login-password', '请输入密码'],
    ['login-captcha', '请输入验证码']
  ])
})

test('change password provides a placeholder for each input', () => {
  assert.deepEqual(fieldPlaceholders(ChangePasswordPage()), [
    ['oldPassword', '请输入旧密码'],
    ['newPassword', '请输入新密码'],
    ['confirmation', '请再次输入新密码']
  ])
})

for (const [scenario, newPassword, error] of [
  ['missing uppercase', 'abcdefg!', '需包含大写字母'],
  ['missing lowercase', 'ABCDEFG!', '需包含小写字母'],
  ['missing special character', 'Abcdefg1', '需包含特殊字符'],
  ['whitespace is not special', 'Abcdefg ', '需包含特殊字符'],
  ['invisible character is not special', 'Abcdefg\u200b', '需包含特殊字符'],
  ['seven characters', 'Abcdef!', '至少 8 位'],
  ['twenty-one characters', `Ab!${'a'.repeat(18)}`, '最多 20 位'],
  ['more than 72 UTF-8 bytes', `Ab!${'🦔'.repeat(18)}`, '最多 72 个 UTF-8 字节'],
  ['valid password', 'Abcdefg!', undefined],
  ['valid password with a Unicode symbol', 'Abcdefg€', undefined]
] as const) {
  test(`change password validates ${scenario}`, async (t) => {
    const values = { oldPassword: 'test-fake-old', newPassword, confirmation: newPassword }
    const setErrors = t.mock.fn<(errors: ReturnType<typeof useChangePassword>['errors']) => void>()
    t.mock.method(React, 'useState', (initial: object) => ('oldPassword' in initial ? [values] : [initial, setErrors]))
    useChangePassword().submit()
    await new Promise<void>((resolve) => setImmediate(resolve))
    assert.deepEqual(
      setErrors.mock.calls.map(({ arguments: [errors] }) => errors),
      error ? [{ newPassword: error }] : [{}, { form: '测试接口错误' }]
    )
  })
}

test('results provide a title and action for forbidden, empty and error states', () => {
  for (const [kind, title] of [
    ['forbidden', '无权访问'],
    ['empty', '暂无数据'],
    ['error', '加载失败']
  ] as const) {
    const view = ResultView({ kind, action: { label: '返回', onClick: () => undefined } })
    assert.equal(view.props.children[0].props.children, title)
    assert.equal(view.props.children[2].props.children, '返回')
  }
})
