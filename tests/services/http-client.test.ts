import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { z } from 'zod'
import type { HttpPort, HttpRequest, HttpResponse } from '@/services/ports'
import { createHttpClient, TRACE_HEADER, type Middleware } from '@/services/http-client'
import { err, ok, type Result } from '@/utils/result'

type Reply = Result<HttpResponse>

/** 按顺序返回预设响应，并记录收到的请求 */
function fakeTransport(...replies: Reply[]): HttpPort & { calls: HttpRequest[] } {
  const calls: HttpRequest[] = []
  return {
    calls,
    async send(req) {
      calls.push(req)
      const next = replies.shift()
      if (!next) throw new Error('fakeTransport: 没有更多预设响应')
      return next
    }
  }
}

const json = (status: number, body: unknown): Reply => ok({ status, headers: {}, body: JSON.stringify(body) })
const envelope = (code: number, data: unknown, message = 'msg', status = code < 600 ? code : 400) =>
  json(status, { code, message, data, traceId: 't', timestamp: 1 })

let seq = 0
const newTraceId = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`
const client = (transport: HttpPort, middlewares: Middleware[] = []) =>
  createHttpClient({ transport, newTraceId, middlewares })

const userSchema = z.object({ id: z.string(), name: z.string() })

describe('http-client', () => {
  test('code=200 时返回经 zod 校验的 data；请求带 query、JSON 体与头', async () => {
    const t = fakeTransport(envelope(200, { id: '1', name: '张三' }, '操作成功', 200))
    const res = await client(t).request({
      method: 'POST',
      path: '/user',
      query: { q: '政务' },
      body: { a: 1 },
      schema: userSchema
    })
    assert.deepEqual(res, { ok: true, value: { id: '1', name: '张三' } })
    assert.equal(t.calls[0].path, '/user?q=%E6%94%BF%E5%8A%A1')
    assert.equal(t.calls[0].body, '{"a":1}')
    assert.equal(t.calls[0].headers['Content-Type'], 'application/json')
  })

  test('data 不符合 schema → invalid_response', async () => {
    const res = await client(fakeTransport(envelope(200, { id: 1 }, 'ok', 200))).request({
      method: 'GET',
      path: '/user',
      schema: userSchema
    })
    assert.equal(!res.ok && res.error.code, 'invalid_response')
  })

  const cases = [
    [401, 'unauthenticated'],
    [403, 'forbidden'],
    [40301, 'password_change_required'],
    [409, 'conflict'],
    [429, 'rate_limited'],
    [500, 'server'],
    [503, 'server'],
    [400, 'business'],
    [40011, 'business']
  ] as const
  for (const [bizCode, code] of cases) {
    test(`业务码 ${bizCode} → ${code}，带后端文案`, async () => {
      const status = bizCode === 40301 ? 403 : bizCode > 599 ? 400 : bizCode
      const res = await client(fakeTransport(envelope(bizCode, null, `后端:${bizCode}`, status))).request({
        method: 'POST',
        path: '/x',
        schema: z.unknown()
      })
      assert.deepEqual(res, { ok: false, error: { code, message: `后端:${bizCode}`, bizCode } })
    })
  }

  test('后端 NON_NULL 省略 data 的失败信封：40301 / HTTP 200 + code 401 都按业务码映射', async () => {
    const c = client(
      fakeTransport(
        json(403, { code: 40301, message: '请先修改初始密码' }),
        json(200, { code: 401, message: '未认证' })
      )
    )
    const a = await c.request({ method: 'POST', path: '/a', schema: z.unknown() })
    const b = await c.request({ method: 'POST', path: '/b', schema: z.unknown() })
    assert.deepEqual(a, {
      ok: false,
      error: { code: 'password_change_required', message: '请先修改初始密码', bizCode: 40301 }
    })
    assert.deepEqual(b, { ok: false, error: { code: 'unauthenticated', message: '未认证', bizCode: 401 } })
  })

  test('非 JSON 响应：2xx → invalid_response；5xx 网关页 → server', async () => {
    const html = (status: number): Reply => ok({ status, headers: {}, body: '<html>bad gateway</html>' })
    const c = client(fakeTransport(html(200), html(502)))
    const a = await c.request({ method: 'POST', path: '/a', schema: z.unknown() })
    const b = await c.request({ method: 'POST', path: '/b', schema: z.unknown() })
    assert.equal(!a.ok && a.error.code, 'invalid_response')
    assert.equal(!b.ok && b.error.code, 'server')
  })

  test('envelope=false 时直接校验整个响应体', async () => {
    const res = await client(fakeTransport(json(200, { v: 1, spki: 'abc' }))).request({
      method: 'GET',
      path: '/crypto/server-key',
      schema: z.object({ v: z.number(), spki: z.string() }),
      envelope: false
    })
    assert.deepEqual(res, { ok: true, value: { v: 1, spki: 'abc' } })
  })

  test('GET 网络错误重试一次后成功', async () => {
    const t = fakeTransport(err('network', 'x'), envelope(200, 'ok', 'ok', 200))
    const res = await client(t).request({ method: 'GET', path: '/a', schema: z.string() })
    assert.deepEqual(res, { ok: true, value: 'ok' })
    assert.equal(t.calls.length, 2)
  })

  test('GET 只重试一次；POST 不重试；业务失败不重试', async () => {
    const g = fakeTransport(err('timeout', 'x'), err('timeout', 'y'))
    const gr = await client(g).request({ method: 'GET', path: '/a', schema: z.unknown() })
    assert.equal(g.calls.length, 2)
    assert.equal(!gr.ok && gr.error.code, 'timeout')

    const p = fakeTransport(err('network', 'x'))
    await client(p).request({ method: 'POST', path: '/a', schema: z.unknown() })
    assert.equal(p.calls.length, 1)

    const b = fakeTransport(envelope(500, null))
    await client(b).request({ method: 'GET', path: '/a', schema: z.unknown() })
    assert.equal(b.calls.length, 1)
  })

  test('每个请求都带符合后端格式的 X-Trace-Id，且各不相同', async () => {
    const t = fakeTransport(envelope(200, null, 'ok', 200), envelope(200, null, 'ok', 200))
    const c = client(t)
    await c.request({ method: 'GET', path: '/a', schema: z.null() })
    await c.request({ method: 'GET', path: '/b', schema: z.null() })
    const ids = t.calls.map((r) => r.headers[TRACE_HEADER])
    for (const id of ids) assert.match(id, /^[A-Za-z0-9-]{8,64}$/)
    assert.notEqual(ids[0], ids[1])
  })

  test('中间件按注册顺序执行，可改写请求和响应', async () => {
    const order: string[] = []
    const tag =
      (name: string): Middleware =>
      async (req, next) => {
        order.push(`${name}>`)
        const res = await next({ ...req, headers: { ...req.headers, [`X-${name}`]: '1' } })
        order.push(`<${name}`)
        return res
      }
    const t = fakeTransport(envelope(200, 1, 'ok', 200))
    await client(t, [tag('A'), tag('B')]).request({ method: 'GET', path: '/a', schema: z.number() })
    assert.deepEqual(order, ['A>', 'B>', '<B', '<A'])
    assert.equal(t.calls[0].headers['X-A'], '1')
    assert.equal(t.calls[0].headers['X-B'], '1')
  })
})
