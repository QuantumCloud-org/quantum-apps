import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test, { mock } from 'node:test'
import { Capacitor } from '@capacitor/core'

const photo = { webPath: 'capacitor://localhost/photo.jpg', format: 'jpeg' }
const coords = { latitude: 1, longitude: 2 }
const calls: unknown[] = []
const loads = new Map<string, number>()
let problem: unknown
let permission = 'granted'
let requestedPermission = 'granted'
let locationPermissions = { location: 'granted', coarseLocation: 'granted' }
let requestedLocationPermissions = locationPermissions

const operation =
  <T>(value: T) =>
  async () => {
    if (problem) throw problem
    return value
  }
const cameraPermissions = () => ({ camera: permission, photos: permission })
const plugins = {
  Camera: {
    checkPermissions: async () => cameraPermissions(),
    requestPermissions: async (options: unknown) => {
      calls.push(options)
      return { camera: requestedPermission, photos: requestedPermission }
    },
    getPhoto: async (options: unknown) => {
      calls.push(options)
      return operation(photo)()
    }
  },
  CapacitorBarcodeScanner: {
    scanBarcode: mock.fn(async (_options: { hint: number }) => operation({ ScanResult: '123', format: 0 })())
  },
  Geolocation: {
    checkPermissions: async () => locationPermissions,
    requestPermissions: mock.fn(async (_options: unknown) => requestedLocationPermissions),
    getCurrentPosition: mock.fn(async (_options: unknown) => operation({ coords })())
  },
  Haptics: { vibrate: operation(undefined) },
  Share: { share: operation({}) },
  Clipboard: { read: operation({ type: 'text/plain', value: '政务' }), write: operation(undefined) }
}

const modules = new Map([
  ['@capacitor/camera', 'Camera'],
  ['@capacitor/barcode-scanner', 'CapacitorBarcodeScanner'],
  ['@capacitor/geolocation', 'Geolocation'],
  ['@capacitor/haptics', 'Haptics'],
  ['@capacitor/share', 'Share'],
  ['@capacitor/clipboard', 'Clipboard']
])

test('native capabilities return Results and share one plugin import per concurrent caller group', async (t) => {
  t.mock.method(Capacitor, 'isNativePlatform', () => true)
  t.mock.method(Capacitor, 'getPlatform', () => 'android')
  const pluginKey = Symbol.for('native capability test plugins')
  Object.defineProperty(globalThis, pluginKey, { value: plugins, configurable: true })
  const hook = registerHooks({
    resolve(specifier, context, next) {
      const plugin = modules.get(specifier)
      if (!plugin) return next(specifier, context)
      loads.set(plugin, (loads.get(plugin) ?? 0) + 1)
      return {
        shortCircuit: true,
        url: `data:text/javascript,export const ${plugin}=globalThis[Symbol.for('native capability test plugins')].${plugin};export const CameraSource={Camera:'CAMERA',Photos:'PHOTOS'},CameraResultType={Uri:'uri'},CapacitorBarcodeScannerTypeHintALLOption={ALL:17}`
      }
    }
  })
  t.after(() => {
    hook.deregister()
    Reflect.deleteProperty(globalThis, pluginKey)
  })

  const api = await import('../../src/platform/device-capabilities')
  const { webPath } = photo
  const image = { webPath, format: 'jpeg' }
  const nativePhotoCalls = (source: string) =>
    calls.filter((entry) => (entry as { source?: string }).source === source).length
  const cases = [
    ['拍照', api.takePhoto, image, new Error('User cancelled photos app')],
    ['相册', api.pickPhoto, image, new Error('User cancelled photos app')],
    ['扫码', api.scanBarcode, '123', { code: 'OS-PLUG-BARC-0006' }],
    ['定位', api.getLocation, coords, new DOMException('', 'AbortError')],
    ['震动', api.vibrate, undefined, new DOMException('', 'AbortError')],
    ['分享', () => api.share({ text: '政务' }), undefined, new Error('Share canceled')],
    ['读剪贴板', api.readClipboard, '政务', new DOMException('', 'AbortError')],
    ['写剪贴板', () => api.writeClipboard('政务'), undefined, new DOMException('', 'AbortError')]
  ] as const
  assert.equal(loads.size, 0)

  for (const [name, run, value, cancellation] of cases) {
    await t.test(name, async () => {
      problem = undefined
      for (const result of await Promise.all([run(), run(), run()])) assert.deepEqual(result, { ok: true, value })
      for (const [reason, code] of [
        [cancellation, 'cancelled'],
        [new DOMException('', 'NotAllowedError'), 'permission-denied'],
        [{ code: 'UNIMPLEMENTED' }, 'unsupported'],
        [new Error('plugin failed'), 'failed']
      ] as const) {
        problem = reason
        const result = await run()
        assert.equal(result.ok, false)
        if (!result.ok) {
          assert.equal(result.error.code, code)
          if (code === 'failed') assert.equal(result.error.cause, reason)
        }
      }
      problem = undefined
    })
  }
  await t.test('scanner returns the new API result and maps native cancellation and denial codes', async () => {
    try {
      const scanner = plugins.CapacitorBarcodeScanner.scanBarcode.mock
      const before = scanner.callCount()
      assert.deepEqual(await api.scanBarcode(), { ok: true, value: '123' })
      assert.deepEqual(scanner.calls[before].arguments, [{ hint: 17 }])
      for (const [code, expected] of [
        ['OS-PLUG-BARC-0006', 'cancelled'],
        ['OS-PLUG-BARC-0007', 'permission-denied']
      ]) {
        problem = { code }
        const result = await api.scanBarcode()
        assert.equal(result.ok || result.error.code, expected)
      }
    } finally {
      problem = undefined
    }
  })

  assert.deepEqual(loads, new Map([...modules.values()].map((name) => [name, 1])))
  assert.equal(plugins.Geolocation.requestPermissions.mock.callCount(), 0)
  assert.equal(nativePhotoCalls('CAMERA'), 7)
  assert.equal(nativePhotoCalls('PHOTOS'), 7)
  assert.equal(calls.filter((entry) => Object.prototype.hasOwnProperty.call(entry, 'permissions')).length, 0)
  assert.deepEqual(calls[0], { source: 'CAMERA', resultType: 'uri', quality: 80, width: 1920, height: 1920 })

  await t.test('permission prompts are scoped and permanent denials skip the operation', async () => {
    calls.length = 0
    permission = 'prompt-with-rationale'
    assert.equal((await api.takePhoto()).ok, true)
    assert.deepEqual(calls[0], { permissions: ['camera'] })
    for (const result of await Promise.all([api.takePhoto(), api.pickPhoto()])) assert.equal(result.ok, true)
    permission = 'limited'
    calls.length = 0
    assert.equal((await api.pickPhoto()).ok, true)
    assert.equal(calls.length, 1)
    permission = 'prompt'
    requestedPermission = 'denied'
    locationPermissions = { location: 'prompt', coarseLocation: 'prompt' }
    requestedLocationPermissions = { location: 'denied', coarseLocation: 'denied' }
    for (const run of [api.pickPhoto, api.getLocation]) {
      const result = await run()
      assert.equal(result.ok || result.error.code, 'permission-denied')
    }
    assert.deepEqual(plugins.Geolocation.requestPermissions.mock.calls[0].arguments, [{ permissions: ['location'] }])
    calls.length = 0
    permission = 'denied'
    const result = await api.takePhoto()
    assert.equal(result.ok || result.error.code, 'permission-denied')
    assert.deepEqual(calls, [])
  })

  await t.test('already authorized approximate location skips the prompt', async () => {
    const requests = plugins.Geolocation.requestPermissions.mock
    const before = requests.callCount()
    const positions = plugins.Geolocation.getCurrentPosition.mock
    const nextPosition = positions.callCount()
    locationPermissions = { location: 'denied', coarseLocation: 'granted' }
    assert.deepEqual(await api.getLocation(), { ok: true, value: coords })
    assert.equal(requests.callCount(), before)
    assert.deepEqual(positions.calls[nextPosition].arguments, [{ enableHighAccuracy: false }])
  })

  await t.test('granting only approximate location from the prompt gives coordinates', async () => {
    const requests = plugins.Geolocation.requestPermissions.mock
    const before = requests.callCount()
    locationPermissions = { location: 'prompt', coarseLocation: 'prompt' }
    requestedLocationPermissions = { location: 'denied', coarseLocation: 'granted' }
    assert.deepEqual(await api.getLocation(), { ok: true, value: coords })
    assert.equal(requests.callCount(), before + 1)
  })
})

test('H5 waits for a late change when the file input supports cancel', async (t) => {
  const { device } = await import('../../src/platform/device')
  const isNative = device.isNative
  Reflect.set(device, 'isNative', false)
  t.after(() => Reflect.set(device, 'isNative', isNative))
  const { pickPhoto } = await import('../../src/platform/device-capabilities')
  const browser = new EventTarget()
  const input = {
    files: [] as File[],
    onchange: () => {},
    oncancel: () => {},
    click() {
      browser.dispatchEvent(new Event('focus'))
      setTimeout(() => {
        this.files = [new File(['image'], 'image.png')]
        this.onchange()
      }, 225)
    }
  }
  const globals = {
    window: browser,
    document: {
      createElement: (tag: string) =>
        tag === 'input'
          ? input
          : { getContext: () => ({ drawImage() {} }), toBlob: (fn: BlobCallback) => fn(new Blob(['jpeg'])) }
    },
    createImageBitmap: async () => ({ width: 1, height: 1, close() {} })
  }
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  const result = await pickPhoto()
  assert.equal(result.ok, true)
  if (result.ok) URL.revokeObjectURL(result.value.webPath)
})
