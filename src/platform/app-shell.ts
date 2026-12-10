import Taro from '@tarojs/taro'
import { device } from './device'
import { createLogger } from './logger'

const log = createLogger('app')

function installGlobalHandlers(): () => void {
  const onError = (e: ErrorEvent) => log.error('未捕获异常', e.error ?? e.message)
  const onRejection = (e: PromiseRejectionEvent) => log.error('未处理的 Promise 拒绝', e.reason)
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  return () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
  }
}

function installBackButton(): () => void {
  const handle = import('@capacitor/app')
    .then(({ App }) =>
      App.addListener('backButton', () => {
        if (Taro.getCurrentPages().length > 1) void Taro.navigateBack()
        else void App.exitApp()
      })
    )
    .catch((e: unknown) => log.warn('注册返回键失败', e))
  return () => void handle.then((h) => h?.remove()).catch((e: unknown) => log.warn('移除返回键监听失败', e))
}

export function setupAppShell(): () => void {
  const cleanups = [installGlobalHandlers()]
  if (device.isNative) {
    cleanups.push(installBackButton())
    void import('@capacitor/status-bar')
      .then(({ StatusBar, Style }) => StatusBar.setStyle({ style: Style.Default }))
      .catch((e: unknown) => log.warn('设置状态栏失败', e))
  }
  return () => cleanups.forEach((c) => c())
}
