import { DeviceFailure } from './device-result'

export async function compressPhoto(file: File, maxEdge: number, quality: number): Promise<string> {
  if (typeof createImageBitmap !== 'function') throw new DeviceFailure('unsupported')
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  try {
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new DeviceFailure('unsupported')
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  } finally {
    bitmap.close()
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality / 100))
  if (!blob) throw new Error('Image encoding failed')
  return URL.createObjectURL(blob)
}
