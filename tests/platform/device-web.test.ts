import assert from 'node:assert/strict'
import test from 'node:test'

test('H5 uses browser APIs and reports unsupported when absent', async (t) => {
  const api = await import('../../src/platform/device-capabilities')
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const setNavigator = (value: unknown) => Object.defineProperty(globalThis, 'navigator', { configurable: true, value })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'navigator', original)
    else Reflect.deleteProperty(globalThis, 'navigator')
  })
  setNavigator({})
  const data = { text: '政务' }
  for (const run of [
    () => api.share(data),
    api.readClipboard,
    () => api.writeClipboard('x'),
    api.getLocation,
    api.vibrate,
    api.scanBarcode,
    api.takePhoto,
    api.pickPhoto
  ]) {
    const result = await run()
    assert.equal(result.ok || result.error.code, 'unsupported')
  }

  const share = t.mock.fn(async (_data: ShareData) => undefined)
  const writeText = t.mock.fn(async (_value: string) => undefined)
  const vibrate = t.mock.fn((_duration: number) => true)
  const coords = { latitude: 31, longitude: 121 }
  const getCurrentPosition = t.mock.fn(
    (success: (position: { coords: typeof coords }) => void, _reject: (error: { code: number }) => void) =>
      success({ coords })
  )
  const query = t.mock.fn(async () => {
    throw new Error('Permissions API unavailable')
  })
  const browser = {
    share,
    vibrate,
    clipboard: { readText: async () => '政务', writeText },
    geolocation: { getCurrentPosition },
    permissions: { query }
  }
  setNavigator(browser)
  const sharing = api.share(data)
  assert.deepEqual(share.mock.calls[0].arguments, [data])
  assert.deepEqual(await sharing, { ok: true, value: undefined })
  assert.deepEqual(await api.readClipboard(), { ok: true, value: '政务' })
  assert.deepEqual(await api.writeClipboard('政务'), { ok: true, value: undefined })
  assert.deepEqual(writeText.mock.calls[0].arguments, ['政务'])
  assert.deepEqual(await api.vibrate(), { ok: true, value: undefined })
  assert.deepEqual(await api.getLocation(), { ok: true, value: coords })
  assert.equal(query.mock.callCount(), 0)
  getCurrentPosition.mock.mockImplementation((_, reject) => reject({ code: 1 }))
  const denied = await api.getLocation()
  assert.equal(denied.ok || denied.error.code, 'permission-denied')
  assert.equal(getCurrentPosition.mock.callCount(), 2)
})

test('H5 phone validates before navigating and maps navigation failures', async (t) => {
  const { dial } = await import('../../src/platform/device-capabilities')
  const original = Object.getOwnPropertyDescriptor(globalThis, 'location')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'location', original)
    else Reflect.deleteProperty(globalThis, 'location')
  })
  const assign = t.mock.fn((_url: string) => {})
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { assign } })
  const invalid = await dial('13800138000;123')
  assert.equal(invalid.ok || invalid.error.code, 'failed')
  assert.equal(assign.mock.callCount(), 0)
  assert.deepEqual(await dial('13800138000'), { ok: true, value: undefined })
  assert.deepEqual(assign.mock.calls[0].arguments, ['tel:13800138000'])
  for (const [reason, code] of [
    [new DOMException('', 'AbortError'), 'cancelled'],
    [new DOMException('', 'SecurityError'), 'permission-denied'],
    [new Error('navigation failed'), 'failed']
  ] as const) {
    assign.mock.mockImplementation(() => {
      throw reason
    })
    const result = await dial('13800138000')
    assert.equal(result.ok || result.error.code, code)
    if (!result.ok && code === 'failed') assert.equal(result.error.cause, reason)
  }
  Reflect.deleteProperty(globalThis, 'location')
  const unsupported = await dial('13800138000')
  assert.equal(unsupported.ok || unsupported.error.code, 'unsupported')
})

test('H5 image picker handles cancellation and returns a resized JPEG object URL', async (t) => {
  const { takePhoto, pickPhoto } = await import('../../src/platform/device-capabilities')
  const file = new File(['image'], 'image.png', { type: 'image/png' })
  const browser = new EventTarget()
  let selected: File[] = []
  const input = {
    files: selected,
    onchange: () => {},
    oncancel: () => {},
    click() {
      if (!selected.length) return this.oncancel()
      browser.dispatchEvent(new Event('focus'))
      queueMicrotask(() => {
        this.files = selected
        this.onchange()
      })
    }
  }
  const drawImage = t.mock.fn()
  const close = t.mock.fn()
  const toBlob = t.mock.fn((callback: BlobCallback, type: string, _quality: number) =>
    callback(new Blob(['jpeg'], { type }))
  )
  const canvas = { getContext: () => ({ drawImage }), width: 0, height: 0, toBlob }
  const globals = {
    window: browser,
    document: { createElement: (tag: string) => (tag === 'input' ? input : canvas) },
    createImageBitmap: async () => ({ width: 3000, height: 1500, close })
  }
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else Reflect.deleteProperty(globalThis, key)
    })
  }

  const pending = takePhoto()
  assert.equal(Reflect.get(input, 'capture'), 'environment')
  const cancelled = await pending
  assert.equal(cancelled.ok || cancelled.error.code, 'cancelled')
  selected = [file]
  const photo = await pickPhoto()
  assert.equal(photo.ok, true)
  if (photo.ok) {
    assert.equal(photo.value.format, 'jpeg')
    assert.match(photo.value.webPath, /^blob:/)
    URL.revokeObjectURL(photo.value.webPath)
  }
  assert.deepEqual([canvas.width, canvas.height], [1920, 960])
  assert.deepEqual(toBlob.mock.calls[0].arguments.slice(1), ['image/jpeg', 0.8])
  assert.equal(close.mock.callCount(), 1)
})

test('H5 image picker cancels after focus returns without a cancel event', { timeout: 1000 }, async (t) => {
  const { takePhoto } = await import('../../src/platform/device-capabilities')
  const browser = new EventTarget()
  const document = { createElement: () => ({ files: [], click: () => browser.dispatchEvent(new Event('focus')) }) }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser })
  Object.defineProperty(globalThis, 'document', { configurable: true, value: document })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'window')
    Reflect.deleteProperty(globalThis, 'document')
  })
  const result = await takePhoto()
  assert.equal(result.ok || result.error.code, 'cancelled')
})
