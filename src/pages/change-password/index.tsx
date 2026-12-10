import { Text, View } from '@tarojs/components'
import { guardPage } from '@/components/route-guard'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Page } from '@/components/ui/page'
import { ResultView } from '@/components/ui/result'
import { PAGES } from '@/config/routes'
import styles from './index.module.scss'
import { useChangePassword } from './use-change-password'

const fields = [
  { name: 'oldPassword', label: '旧密码', placeholder: '请输入旧密码', autoComplete: 'current-password' },
  { name: 'newPassword', label: '新密码', placeholder: '请输入新密码', autoComplete: 'new-password' },
  { name: 'confirmation', label: '确认新密码', placeholder: '请再次输入新密码', autoComplete: 'new-password' }
] as const

function ChangePasswordPage() {
  const { values, errors, update, loading, forbidden, back, submit } = useChangePassword()
  return (
    <Page title={PAGES.changePassword.title} onBack={back}>
      {forbidden ? (
        <ResultView
          kind='forbidden'
          action={back ? { label: '返回', onClick: back } : { label: '重试', onClick: submit }}
        />
      ) : (
        <View className='grid gap-4'>
          <View className={styles.card}>
            {fields.map(({ name, label, placeholder, autoComplete }) => (
              <Field
                key={name}
                id={name}
                label={label}
                placeholder={placeholder}
                value={values[name]}
                onChange={(value) => update(name, value)}
                onConfirm={name === 'confirmation' ? submit : undefined}
                autoComplete={autoComplete}
                password
                disabled={loading}
                error={errors[name]}
              />
            ))}
            <Text className={styles.rules}>8–20 位，须包含大写字母、小写字母和特殊字符</Text>
          </View>
          {errors.form && (
            <View role='alert' className={styles.error}>
              {errors.form}
            </View>
          )}
          <Button onClick={submit} loading={loading}>
            {loading ? '正在保存…' : '保存新密码'}
          </Button>
        </View>
      )}
    </Page>
  )
}

export default guardPage('changePassword', ChangePasswordPage)
