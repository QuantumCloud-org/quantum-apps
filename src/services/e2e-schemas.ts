import { z } from 'zod'
import { fromBase64Url } from '@/utils/encoding'
import { E2E_VERSION } from './e2e-primitives'

export const serverKeySchema = z.object({ v: z.literal(E2E_VERSION), spki: z.string().length(124) })
export const handshakeSchema = z.object({
  v: z.literal(E2E_VERSION),
  kid: z
    .string()
    .length(22)
    .refine((kid) => fromBase64Url(kid)?.length === 16),
  serverPub: z.string().length(88),
  salt: z.string().length(44),
  sig: z.string().length(88),
  expiresIn: z.number().int().positive().max(2147483647)
})

export const encryptedResponseSchema = z.object({
  v: z.literal(E2E_VERSION),
  iv: z.string().length(16),
  ct: z.string().min(24)
})
