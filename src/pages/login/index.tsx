import { Image, Switch, Text, View } from '@tarojs/components'
import { guardPage } from '@/components/route-guard'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Page } from '@/components/ui/page'
import { ResultView } from '@/components/ui/result'
import { appEnv } from '@/config/env'
import styles from './index.module.scss'
import { useLogin } from './use-login'

function LoginPage() {
  const {
    values,
    update,
    errors,
    captcha,
    reloadCaptcha,
    signingIn,
    loadingCaptcha,
    submit,
    rememberKey,
    forbidden,
    retry
  } = useLogin()
  if (forbidden)
    return (
      <Page title={appEnv.app.name}>
        <ResultView kind='forbidden' action={{ label: '重试', onClick: retry }} />
      </Page>
    )
  return (
    <Page title={appEnv.app.name}>
      <View className='grid gap-4'>
        <View className={styles.card}>
          <Field
            id='login-account'
            label='账号'
            placeholder='请输入账号'
            value={values.username}
            onChange={(value) => update('username', value)}
            autoComplete='username'
            maxLength={50}
            disabled={signingIn}
            error={errors.username}
          />
          <Field
            id='login-password'
            label='密码'
            placeholder='请输入密码'
            value={values.password}
            onChange={(value) => update('password', value)}
            autoComplete='current-password'
            maxLength={100}
            password
            disabled={signingIn}
            error={errors.password}
          />
          <Field
            id='login-captcha'
            label='验证码'
            placeholder='请输入验证码'
            value={values.captchaCode}
            onChange={(value) => update('captchaCode', value)}
            onConfirm={submit}
            autoComplete='off'
            maxLength={captcha?.length}
            disabled={signingIn || !captcha}
            error={errors.captchaCode}
            action={
              <Button
                variant='secondary'
                size='compact'
                label='刷新验证码'
                loading={loadingCaptcha}
                disabled={signingIn}
                onClick={reloadCaptcha}
              >
                {captcha ? (
                  <Image className={styles.captcha} src={captcha.image} mode='aspectFit' aria-label='当前验证码' />
                ) : (
                  '刷新'
                )}
              </Button>
            }
          />
          <View className={styles.remember}>
            <Text id='remember-label'>记住我</Text>
            <Switch
              checked={values.rememberMe}
              color='var(--primary)'
              className={styles.switch}
              nativeProps={{
                role: 'switch',
                'aria-labelledby': 'remember-label',
                'aria-checked': values.rememberMe,
                'aria-disabled': signingIn,
                tabIndex: signingIn ? -1 : 0,
                onKeyDown: rememberKey
              }}
              disabled={signingIn}
              onChange={(event) => update('rememberMe', event.detail.value)}
            />
          </View>
          {errors.form && (
            <View className={styles.error} role='alert'>
              {errors.form}
            </View>
          )}
        </View>
        <Button onClick={submit} loading={signingIn} disabled={!captcha}>
          {signingIn ? '正在登录…' : '登录'}
        </Button>
      </View>
    </Page>
  )
}

export default guardPage('login', LoginPage)
