import assert from 'node:assert/strict'
import test from 'node:test'

const url = 'https://example.invalid/api'
const request = {
  method: 'PATCH',
  path: '/items?q=first%20item',
  headers: { 'Content-Type': 'application/json', 'X-E2E-Kid': 'test-key' },
  body: '{ "ct": "test" }'
} as const
Object.defineProperty(globalThis, '__APP_ENV__', { value: { mode: 'test' } })

const adapter = import('../../src/platform/http.h5')

test('AC1 H5 passes request options and preserves status, lowercase headers and raw response text', async (t) => {
  const { createHttp } = await adapter
  const body = ' { "ct": "original" }\n'
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async (..._args: Parameters<typeof globalThis.fetch>) =>
      new Response(body, {
        status: 409,
        headers: { 'X-E2E': '1', 'Content-Type': 'application/json' }
      })
  )

  assert.deepEqual(await createHttp(url, 1000).send(request), {
    ok: true,
    value: { status: 409, headers: { 'content-type': 'application/json', 'x-e2e': '1' }, body }
  })
  const [[target, options]] = fetch.mock.calls.map(({ arguments: args }) => args)
  assert.equal(target, url + request.path)
  assert.deepEqual(options, {
    method: request.method,
    headers: request.headers,
    body: request.body,
    credentials: 'include',
    signal: options?.signal
  })
  assert.ok(options?.signal instanceof AbortSignal)
})

test('AC1 H5 aborts a stalled response body and returns the timeout message', async (t) => {
  const { createHttp } = await adapter
  const fetch = t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, options?: RequestInit) => {
    return new Response(
      new ReadableStream({
        start(controller) {
          options?.signal?.addEventListener('abort', () => controller.error(options.signal?.reason), { once: true })
        }
      })
    )
  })

  const response = await createHttp(url, 10).send({ method: 'GET', path: '/slow', headers: {} })
  assert.deepEqual(response, { ok: false, error: { code: 'timeout', message: '请求超时，请稍后重试' } })
  const [, options] = fetch.mock.calls[0].arguments
  assert.equal(options?.body, undefined)
  assert.equal(options?.signal?.aborted, true)
})

test('AC1 H5 aborts fetch itself before headers and returns timeout', { timeout: 1000 }, async (t) => {
  const { createHttp } = await adapter
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    (_input: RequestInfo | URL, options?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        options?.signal?.addEventListener('abort', () => reject(options.signal?.reason), { once: true })
      })
  )
  assert.deepEqual(await createHttp(url, 10).send(request), {
    ok: false,
    error: { code: 'timeout', message: '请求超时，请稍后重试' }
  })
  assert.equal(fetch.mock.callCount(), 1)
  const [, options] = fetch.mock.calls[0].arguments
  assert.equal(options?.signal?.aborted, true)
})

test('AC1 H5 returns network for a rejected fetch', async (t) => {
  const { createHttp } = await adapter
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Failed to fetch')
  })
  assert.deepEqual(await createHttp(url, 1000).send(request), {
    ok: false,
    error: { code: 'network', message: '网络连接失败，请检查网络后重试' }
  })
  assert.equal(fetch.mock.callCount(), 1)
})
