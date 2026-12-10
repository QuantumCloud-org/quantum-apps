import Taro from '@tarojs/taro'
import type { AppError } from '@/utils/result'
import { createLogger } from './logger'

const log = createLogger('feedback')
const TOAST_MS = 2000

export type ToastKind = 'none' | 'success' | 'error'

export function toast(message: string, kind: ToastKind = 'none'): void {
  Taro.showToast({ title: message, icon: kind, duration: TOAST_MS }).catch((e: unknown) => log.warn('toast 失败', e))
}

export const showError = (error: AppError): void => toast(error.message)

export async function withLoading<T>(task: () => Promise<T>, title = '加载中'): Promise<T> {
  await Taro.showLoading({ title, mask: true })
  try {
    return await task()
  } finally {
    Taro.hideLoading()
  }
}

export interface ConfirmOptions {
  title: string
  content?: string
  confirmText?: string
  cancelText?: string
}

export async function confirm({ title, content = '', confirmText = '确定', cancelText = '取消' }: ConfirmOptions) {
  const res = await Taro.showModal({ title, content, confirmText, cancelText })
  return res.confirm
}
