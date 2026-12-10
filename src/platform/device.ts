import { Capacitor } from '@capacitor/core'

export type RuntimePlatform = 'ios' | 'android' | 'web'

export const device = {
  isNative: Capacitor.isNativePlatform(),
  platform: Capacitor.getPlatform() as RuntimePlatform
} as const

export function lazy<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined
  return () => (pending ??= load())
}
