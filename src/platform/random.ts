import { uuidV4 } from '@/utils/encoding'

export const randomBytes = (length: number) => globalThis.crypto.getRandomValues(new Uint8Array(length))

const UUID_BYTES = 16
export const newUuid = (): string => uuidV4(randomBytes(UUID_BYTES))
