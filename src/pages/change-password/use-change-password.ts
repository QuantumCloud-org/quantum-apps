import { useState } from 'react'
import { useAsync } from '@/hooks/use-async'
import { useAuth } from '@/hooks/use-auth'
import { auth, navigation, toast } from '@/platform'

const initial = { oldPassword: '', newPassword: '', confirmation: '' }
type FieldName = keyof typeof initial
type PasswordErrors = Partial<Record<FieldName | 'form', string>>

function newPasswordError(password: string) {
  if (!password.trim()) return '请输入新密码'
  if (new TextEncoder().encode(password).length > 72) return '最多 72 个 UTF-8 字节'
  if (password.length < 8) return '至少 8 位'
  if (password.length > 20) return '最多 20 位'
  if (!/\p{Lu}/u.test(password)) return '需包含大写字母'
  if (!/\p{Ll}/u.test(password)) return '需包含小写字母'
  if (!/[\p{P}\p{S}]/u.test(password)) return '需包含特殊字符'
}

export function useChangePassword() {
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<PasswordErrors>({})
  const { pwdResetRequired } = useAuth()
  const {
    run: changePassword,
    loading,
    state
  } = useAsync(async (input: Parameters<typeof auth.changePassword>[0]) => {
    const result = await auth.changePassword(input)
    if (result.ok) toast('密码已修改，请重新登录', 'success')
    return result
  })

  function update(name: FieldName, value: string) {
    setValues((previous) => ({ ...previous, [name]: value }))
  }

  async function submit() {
    const { oldPassword, newPassword, confirmation } = values
    const error = newPasswordError(newPassword)
    const nextErrors = {
      ...(!oldPassword.trim() && { oldPassword: '请输入旧密码' }),
      ...(error && { newPassword: error }),
      ...(newPassword !== confirmation && { confirmation: '两次密码不一致' })
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    const result = await changePassword({ oldPassword, newPassword })
    if (result && !result.ok) setErrors({ form: result.error.message })
  }

  return {
    values,
    errors,
    update,
    loading,
    forbidden: state.status === 'error' && state.error.code === 'forbidden',
    back: pwdResetRequired ? undefined : () => void navigation.back(),
    submit: () => void submit()
  }
}
