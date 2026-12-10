import { z } from 'zod'
import { err, type Result } from '@/utils/result'
import type { HttpClient } from './http-client'

const integer = z.int().nonnegative()
const long = z.union([integer, z.string().regex(/^\d+$/).transform(Number).pipe(integer)])
const positiveLong = long.refine((value) => value > 0)
const userSchema = z.object({
  id: z.string().regex(/^\d+$/),
  username: z.string().min(1),
  nickname: z.string().nullish()
})
const pageSchema = z.object({
  pageNum: positiveLong,
  pageSize: positiveLong,
  total: long,
  pages: long,
  records: z.array(userSchema)
})

export type UserPage = z.infer<typeof pageSchema>
export interface PageQuery {
  pageNum: number
  pageSize: number
}

/** Decode the paginated SysUserController.list response through the common HTTP client. */
export async function listUsers(client: HttpClient, { pageNum, pageSize }: PageQuery): Promise<Result<UserPage>> {
  const result = await client.request({
    method: 'GET',
    path: '/system/user/list',
    query: { pageNum, pageSize },
    schema: pageSchema
  })
  return !result.ok && result.error.code === 'invalid_response' ? err('business', result.error.message) : result
}
