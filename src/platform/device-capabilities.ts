import { isMobilePhone } from '@/utils/validators'
import { device } from './device'
import { DeviceFailure, deviceResult } from './device-result'

export const scanBarcode = () =>
  deviceResult(async () => {
    if (!device.isNative) throw new DeviceFailure('unsupported')
    return (await import('./device-native')).scanBarcode()
  })

export const dial = (number: string) =>
  deviceResult(() => {
    if (!isMobilePhone(number)) throw new DeviceFailure('failed', '请输入有效的手机号码')
    if (!globalThis.location) throw new DeviceFailure('unsupported')
    globalThis.location.assign(`tel:${number}`)
  })

export const vibrate = () =>
  deviceResult(async () => {
    if (device.isNative) return (await import('./device-native')).vibrate()
    if (!globalThis.navigator?.vibrate) throw new DeviceFailure('unsupported')
    if (!navigator.vibrate(300)) throw new Error('Browser rejected vibration')
  })

export const share = (data: Pick<ShareData, 'title' | 'text' | 'url'>) =>
  deviceResult(async () => {
    if (device.isNative) return (await import('./device-native')).share(data)
    if (!globalThis.navigator?.share) throw new DeviceFailure('unsupported')
    await navigator.share(data)
  })

export const readClipboard = () =>
  deviceResult(async () => {
    if (device.isNative) return (await import('./device-native')).readClipboard()
    if (!globalThis.navigator?.clipboard?.readText) throw new DeviceFailure('unsupported')
    return navigator.clipboard.readText()
  })

export const writeClipboard = (text: string) =>
  deviceResult(async () => {
    if (device.isNative) return (await import('./device-native')).writeClipboard(text)
    if (!globalThis.navigator?.clipboard?.writeText) throw new DeviceFailure('unsupported')
    return navigator.clipboard.writeText(text)
  })

export const getLocation = () =>
  deviceResult(async () => {
    if (device.isNative) return (await import('./device-native')).getLocation()
    if (!globalThis.navigator?.geolocation) throw new DeviceFailure('unsupported')
    return new Promise<GeolocationCoordinates>((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(({ coords }) => resolve(coords), reject, { timeout: 10_000 })
    )
  })

const MAX_EDGE = 1920
const JPEG_QUALITY = 80

export interface DevicePhoto {
  /** H5 的 blob URL 由调用方在用完后撤销。 */
  webPath: string
  format: string
}

function chooseFile(capture: boolean): Promise<File | undefined> {
  if (typeof document === 'undefined') throw new DeviceFailure('unsupported')
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  if (capture) input.capture = 'environment'
  return new Promise((resolve) => {
    const finish = () => {
      window.removeEventListener('focus', onFocus)
      resolve(input.files?.[0])
    }
    // Some WebViews return focus before delivering the file input event.
    const onFocus = () => setTimeout(finish, 200)
    if ('oncancel' in input) input.oncancel = finish
    else window.addEventListener('focus', onFocus, { once: true })
    input.onchange = finish
    input.click()
  })
}

type PhotoSource = 'camera' | 'photos'
async function photo(source: PhotoSource): Promise<DevicePhoto> {
  if (device.isNative) return (await import('./device-native')).photo(source, MAX_EDGE, JPEG_QUALITY)
  const file = await chooseFile(source === 'camera')
  if (!file) throw new DeviceFailure('cancelled')
  const { compressPhoto } = await import('./device-photo-web')
  return { webPath: await compressPhoto(file, MAX_EDGE, JPEG_QUALITY), format: 'jpeg' }
}

export const takePhoto = () => deviceResult(() => photo('camera'))
export const pickPhoto = () => deviceResult(() => photo('photos'))
