import { canvasBlob, drawRotated, loadImage } from './image'
import type { ScanPart } from './scanLayout'
import { asset } from './ui'

const url = () => new URL(asset('api/advanced-scan'), document.baseURI)

export async function advancedScanAvailable(signal: AbortSignal) {
  const response = await fetch(url(), { signal, cache: 'no-store' })
  return response.ok && (await response.json()).available === true
}

export async function readAdvancedScan(photo: File, signal: AbortSignal): Promise<ScanPart[]> {
  if (!navigator.onLine) throw new Error('Connect to Wi-Fi or mobile data to use Advanced Scan.')
  const image = await loadImage(photo)
  let blob = await canvasBlob(drawRotated(image, 0, 2900).surface, .94)
  if (blob.size > 3_800_000) blob = await canvasBlob(drawRotated(image, 0, 2300).surface, .85)
  if (blob.size > 3_800_000) throw new Error('This photo is too large for Advanced Scan. Try a tighter crop.')
  const response = await fetch(url(), {
    method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob, signal, cache: 'no-store',
  })
  const result = await response.json().catch(() => undefined)
  if (!response.ok || !Array.isArray(result?.parts)) {
    throw new Error(result?.error ?? 'Advanced Scan is unavailable right now. Your offline result is still here.')
  }
  return result.parts
}
