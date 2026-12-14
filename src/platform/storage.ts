import type { KeyValueStore } from '@/services/ports'
import { fromSyncStorage } from '@/services/storage'
import { device, lazy } from './device'

const preferences = lazy(() => import('@capacitor/preferences').then(({ Preferences }) => Preferences))

/** 原生 App：系统偏好存储（iOS UserDefaults / Android SharedPreferences），不会被 WebView 清缓存清掉 */
const nativeStore: KeyValueStore = {
  get: async (key) => (await (await preferences()).get({ key })).value,
  set: async (key, value) => (await preferences()).set({ key, value }),
  remove: async (key) => (await preferences()).remove({ key })
}

/**
 * H5：直接用 localStorage，拿到的是原始字符串。
 * 不用 Taro storage：它会自己包一层 JSON，原始数据损坏时只返回空串，上层分不清「不存在」和「已损坏」
 */
const webStore = fromSyncStorage({
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
  removeItem: (key) => window.localStorage.removeItem(key)
})

export const keyValueStore: KeyValueStore = device.isNative ? nativeStore : webStore
