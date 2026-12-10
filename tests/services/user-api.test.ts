import assert from 'node:assert/strict'
import test from 'node:test'
import { createHttpClient } from '@/services/http-client'
import { listUsers } from '@/services/user-api'
import { ok } from '@/utils/result'

const page = {
  pageNum: 2,
  pageSize: 20,
  total: 21,
  pages: 2,
  records: [{ id: '9007199254740993', username: 'test', nickname: '测试' }]
}

function client(status: number, code: number, data: unknown) {
  return createHttpClient({
    newTraceId: () => 'test-trace-id',
    transport: {
      send: async (request) => {
        assert.equal(request.method, 'GET')
        assert.equal(request.path, '/system/user/list?pageNum=2&pageSize=20')
        return ok({ status, headers: {}, body: JSON.stringify({ code, data }) })
      }
    }
  })
}

test('decodes PageResult and preserves a Long ID without losing precision', async () => {
  assert.deepEqual(await listUsers(client(200, 200, page), { pageNum: 2, pageSize: 20 }), ok(page))
})

test('invalid page data yields a business error without throwing', async () => {
  const response = await listUsers(client(200, 200, { ...page, records: false }), { pageNum: 2, pageSize: 20 })
  assert.equal(response.ok ? 'success' : response.error.code, 'business')
})

test('HTTP and business 403 both become forbidden', async () => {
  for (const [status, code] of [
    [403, 200],
    [200, 403]
  ]) {
    const response = await listUsers(client(status, code, page), { pageNum: 2, pageSize: 20 })
    assert.equal(response.ok ? 'success' : response.error.code, 'forbidden')
  }
})

test('accepts pagination metadata serialized as Java long strings', async () => {
  const java = { ...page, pageNum: '2', pageSize: '20', total: '21', pages: '2' }
  assert.deepEqual(await listUsers(client(200, 200, java), { pageNum: 2, pageSize: 20 }), ok(page))
})

test('a late response does not write state after the request hook unmounts', async (t) => {
  const { default: React } = await import('react')
  let resolve: (value: ReturnType<typeof ok<string>>) => void = () => assert.fail('request not started')
  const pending = new Promise<ReturnType<typeof ok<string>>>((finish) => {
    resolve = finish
  })
  const writes: unknown[] = []
  const lifecycle: { dispose?: ReturnType<React.EffectCallback> } = {}
  t.mock.method(React, 'useState', (initial: unknown) => [initial, (next: unknown) => writes.push(next)])
  t.mock.method(React, 'useRef', (initial: unknown) => ({ current: initial }))
  t.mock.method(React, 'useEffect', (effect: React.EffectCallback) => {
    lifecycle.dispose = effect()
  })
  t.mock.method(React, 'useCallback', (callback: unknown) => callback)
  const { useAsync } = await import('../../src/hooks/use-async')
  const { run } = useAsync(() => pending)
  const request = run()
  assert.deepEqual(writes, [{ status: 'loading' }])
  if (typeof lifecycle.dispose !== 'function') assert.fail('missing unmount cleanup')
  lifecycle.dispose()
  resolve(ok('late result'))
  assert.equal(await request, null)
  assert.deepEqual(writes, [{ status: 'loading' }])
})
