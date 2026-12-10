import type { PermissionStatus } from '@capacitor/geolocation'
import { lazy } from './device'
import type { DevicePhoto } from './device-capabilities'
import { authorize } from './device-result'

const loadScanner = /*#__PURE__*/ lazy(() => import('@capacitor/barcode-scanner'))
const loadHaptics = /*#__PURE__*/ lazy(() => import('@capacitor/haptics'))
const loadSharing = /*#__PURE__*/ lazy(() => import('@capacitor/share'))
const loadClipboard = /*#__PURE__*/ lazy(() => import('@capacitor/clipboard'))
const loadCamera = /*#__PURE__*/ lazy(() => import('@capacitor/camera'))
const loadGeolocation = /*#__PURE__*/ lazy(() => import('@capacitor/geolocation'))
const locationPermission = ({ location, coarseLocation }: PermissionStatus) =>
  coarseLocation === 'granted' ? coarseLocation : location

export async function scanBarcode() {
  // 扫码器在原生界面申请相机权限，并通过错误码报告拒绝。
  const { CapacitorBarcodeScanner, CapacitorBarcodeScannerTypeHintALLOption } = await loadScanner()
  const { ScanResult } = await CapacitorBarcodeScanner.scanBarcode({
    hint: CapacitorBarcodeScannerTypeHintALLOption.ALL
  })
  return ScanResult
}

export async function getLocation() {
  const { Geolocation } = await loadGeolocation()
  let status = await Geolocation.checkPermissions()
  await authorize(Promise.resolve(locationPermission(status)), async () => {
    status = await Geolocation.requestPermissions({ permissions: ['location'] })
    return locationPermission(status)
  })
  return (await Geolocation.getCurrentPosition({ enableHighAccuracy: status.location === 'granted' })).coords
}

export async function photo(source: 'camera' | 'photos', maxEdge: number, quality: number): Promise<DevicePhoto> {
  const { Camera, CameraResultType, CameraSource } = await loadCamera()
  await authorize(
    Camera.checkPermissions().then((status) => status[source]),
    async () => (await Camera.requestPermissions({ permissions: [source] }))[source]
  )
  // URI mode also avoids the base64 thumbnail returned by the newer camera methods.
  const { webPath, format } = await Camera.getPhoto({
    source: source === 'camera' ? CameraSource.Camera : CameraSource.Photos,
    resultType: CameraResultType.Uri,
    quality,
    width: maxEdge,
    height: maxEdge
  })
  if (!webPath || !format) throw new Error('Camera returned no image path or format')
  return { webPath, format }
}

export const vibrate = () => loadHaptics().then(({ Haptics }) => Haptics.vibrate())

export async function share(data: Pick<ShareData, 'title' | 'text' | 'url'>) {
  const { Share } = await loadSharing()
  await Share.share(data)
}

export const readClipboard = () => loadClipboard().then(async ({ Clipboard }) => (await Clipboard.read()).value)

export const writeClipboard = (text: string) =>
  loadClipboard().then(({ Clipboard }) => Clipboard.write({ string: text }))
