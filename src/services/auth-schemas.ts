import { z } from 'zod'

export const tokenSchema = z.object({
  accessToken: z
    .string()
    .transform((token) => token.trim().replace(/^Bearer\s+/i, ''))
    .pipe(z.string().regex(/^\S+$/)),
  expiresIn: z.number().int().positive(),
  sessionId: z.string().min(1)
})

export const loginSchema = tokenSchema.extend({ pwdResetRequired: z.boolean() })

export const userSchema = z.object({
  username: z.string().min(1),
  nickname: z.string().nullish(),
  roles: z.array(z.string()),
  permissions: z.array(z.string()),
  pwdResetRequired: z.boolean().optional()
})

export type UserProfile = z.infer<typeof userSchema>
