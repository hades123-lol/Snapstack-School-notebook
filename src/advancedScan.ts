import type { OcrResultItem } from '@paddleocr/paddleocr-js'
import { organizePage, type ScanPart } from './scanLayout'
import type { ScanLine } from './scanGeometry'
import { asset } from './ui'

const modelPath = new URL(asset('paddle/v1/'), document.baseURI)
const assets = [
  'worker.js', 'PP-OCRv5_mobile_det.tar', 'PP-OCRv5_mobile_rec.tar',
  'ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm',
]
const cacheName = 'snapstack-paddle-v1'

export type AdvancedScanProgress =
  | { phase: 'download'; completed: number; total: number }
  | { phase: 'prepare' | 'setup' | 'read' }

export async function advancedScanReady() {
  const cache = await caches.open(cacheName)
  const cached = await Promise.all(assets.map(name => cache.match(new URL(name, modelPath), { ignoreVary: true })))
  return cached.every(Boolean)
}

async function prepare(signal: AbortSignal, progress: (state: AdvancedScanProgress) => void) {
  const cache = await caches.open(cacheName)
  const urls = assets.map(name => new URL(name, modelPath))
  const matches = await Promise.all(urls.map(url => cache.match(url, { ignoreVary: true })))
  const missing = urls.filter((_, index) => !matches[index])
  for (const [index, url] of missing.entries()) {
    signal.throwIfAborted()
    if (!navigator.onLine) throw new Error('Connect to Wi-Fi or mobile data to download the Advanced Scan files.')
    progress({ phase: 'download', completed: assets.length - missing.length + index, total: assets.length })
    const response = await fetch(url, { signal })
    if (!response.ok) throw new Error('Could not download the scanner. Try again with a stable connection.')
    await cache.put(url, response)
  }
}

function organizeItems(items: OcrResultItem[]) {
  const lines: ScanLine[] = items.flatMap(({ poly, text, score }) => {
    if (!poly.length || !/[\p{L}\p{N}]/u.test(text) || score < .45) return []
    const bbox = {
      x0: Math.min(...poly.map(point => point[0])), x1: Math.max(...poly.map(point => point[0])),
      y0: Math.min(...poly.map(point => point[1])), y1: Math.max(...poly.map(point => point[1])),
    }
    const line = { text: text.trim(), confidence: score * 100, bbox }
    return [{ ...line, words: [line] }]
  }).sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0)
  return organizePage({
    text: lines.map(line => line.text).join('\n'), confidence: 0, rotateRadians: 0,
    blocks: [{ paragraphs: lines.map(line => ({ lines: [line] })) }],
  })
}

export async function readAdvancedScan(photo: File, outerSignal: AbortSignal, progress: (state: AdvancedScanProgress) => void): Promise<ScanPart[]> {
  await prepare(AbortSignal.any([outerSignal, AbortSignal.timeout(300_000)]), progress)
  const signal = AbortSignal.any([outerSignal, AbortSignal.timeout(120_000)])
  signal.throwIfAborted()
  progress({ phase: 'setup' })
  const { PaddleOCR } = await import('@paddleocr/paddleocr-js')
  signal.throwIfAborted()
  let worker: Worker | undefined
  let fail: (reason: unknown) => void = () => {}
  const stopped = new Promise<never>((_resolve, reject) => { fail = reject })
  const abort = () => fail(signal.reason)
  signal.addEventListener('abort', abort, { once: true })
  try {
    const ocr = await Promise.race([PaddleOCR.create({
      worker: { createWorker: () => {
        worker = new Worker(new URL('worker.js', modelPath), { type: 'module' })
        worker.addEventListener('error', () => fail(new Error('This browser could not start Advanced Scan.')), { once: true })
        return worker
      } },
      textDetectionModelName: 'PP-OCRv5_mobile_det',
      textRecognitionModelName: 'PP-OCRv5_mobile_rec',
      textDetectionModelAsset: { url: new URL('PP-OCRv5_mobile_det.tar', modelPath).href },
      textRecognitionModelAsset: { url: new URL('PP-OCRv5_mobile_rec.tar', modelPath).href },
      ortOptions: { backend: 'wasm', wasmPaths: modelPath.href, numThreads: 1 },
      textDetLimitSideLen: 1600,
      textDetLimitType: 'max',
      textRecognitionBatchSize: 4,
    }), stopped])
    progress({ phase: 'read' })
    const [result] = await Promise.race([ocr.predict(photo), stopped])
    return organizeItems(result?.items ?? [])
  } finally {
    signal.removeEventListener('abort', abort)
    worker?.terminate()
  }
}
