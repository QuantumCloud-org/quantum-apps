import type { Schema } from '@/utils/json'
import type { Middleware } from './http-client'
import type { KeyValueStore } from './ports'
import { persisted } from './storage'

export const DEVICE_HEADER = 'X-Device-Id'
const uuidV4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const deviceIdSchema: Schema<string> = {
  safeParse: (value) =>
    typeof value === 'string' && uuidV4.test(value) ? { success: true, data: value } : { success: false }
}

export function createDeviceId(storage: KeyValueStore, newUuid: () => string): () => Promise<string> {
  const item = persisted(storage, 'auth.device-id', deviceIdSchema)
  let flight: Promise<string> | undefined

  async function load(): Promise<string> {
    const stored = await item.read().catch(() => null)
    if (stored) return stored
    const id = newUuid()
    await item.write(id).catch(() => undefined)
    return id
  }

  return () => (flight ??= load())
}

export const withDeviceId =
  (deviceId: () => Promise<string>): Middleware =>
  async (req, next) => {
    const headers = Object.fromEntries(
      Object.entries(req.headers).filter(([name]) => name.toLowerCase() !== 'x-device-id')
    )
    return next({ ...req, headers: { ...headers, [DEVICE_HEADER]: await deviceId() } })
  }
