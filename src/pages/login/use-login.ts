import { useEffect, useState } from 'react'
import { useAsync } from '@/hooks/use-async'
import { auth } from '@/platform'

const initial = { username: '', password: '', captchaCode: '', rememberMe: false }
type FieldName = 'username' | 'password' | 'captchaCode'
type LoginErrors = Partial<Record<FieldName | 'form', string>>

function validate({ username, password, captchaCode }: typeof initial): LoginErrors {
  return {
    ...(!username.trim() && { username: '请输入账号' }),
    ...(!password.trim() && { password: '请输入密码' }),
    ...(!captchaCode.trim() && { captchaCode: '请输入验证码' })
  }
}

export function useLogin() {
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<LoginErrors>({})
  const { run: fetchCaptcha, state: captchaState, loading: loadingCaptcha } = useAsync(auth.captcha)
  const { run: signIn, loading: signingIn, state: loginState, reset: resetLogin } = useAsync(auth.login)
  const captcha = captchaState.status === 'success' ? captchaState.data : undefined

  useEffect(() => {
    void fetchCaptcha()
  }, [fetchCaptcha])

  function update<K extends keyof typeof initial>(name: K, value: (typeof initial)[K]) {
    setValues((previous) => ({ ...previous, [name]: value }))
  }

  function reloadCaptcha() {
    update('captchaCode', '')
    void fetchCaptcha()
  }

  async function submit() {
    if (!captcha || signingIn) return
    const nextErrors = validate(values)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    const result = await signIn({
      ...values,
      username: values.username.trim(),
      captchaCode: values.captchaCode.trim(),
      captchaKey: captcha.key
    })
    if (result && !result.ok) {
      setErrors({ form: result.error.message })
      reloadCaptcha()
    }
  }

  const loginForbidden = loginState.status === 'error' && loginState.error.code === 'forbidden'
  const captchaForbidden = captchaState.status === 'error' && captchaState.error.code === 'forbidden'
  return {
    values,
    forbidden: loginForbidden || captchaForbidden,
    retry: () => {
      resetLogin()
      setErrors({})
      reloadCaptcha()
    },
    rememberKey: (event: { key: string; preventDefault: () => void }) => {
      if (!signingIn && (event.key === ' ' || event.key === 'Enter')) {
        event.preventDefault()
        update('rememberMe', !values.rememberMe)
      }
    },
    update,
    errors: { ...errors, captchaCode: captchaState.status === 'error' ? '验证码加载失败，请刷新' : errors.captchaCode },
    captcha,
    reloadCaptcha,
    signingIn,
    loadingCaptcha,
    submit: () => void submit()
  }
}
