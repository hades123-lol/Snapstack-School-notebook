import type { Page } from 'tesseract.js'
import { drawRotated, loadImage } from './image'
import { organizePage, partsToText, type ScanPart } from './scanLayout'
import { asset } from './ui'

export type TextResult = { text: string; parts: ScanPart[]; unreadable: boolean }

function enhanceContrast(surface: HTMLCanvasElement, context: CanvasRenderingContext2D) {
  const pixels = context.getImageData(0, 0, surface.width, surface.height)
  const histogram = new Uint32Array(256)
  const data = pixels.data
  for (let i = 0; i < data.length; i += 4) {
    const gray = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])
    histogram[gray]++
    data[i] = gray
  }
  const pixelCount = data.length / 4
  function percentile(percent: number) {
    let count = 0
    return histogram.findIndex(value => (count += value) >= pixelCount * percent)
  }
  const low = percentile(0.008)
  const high = percentile(0.993)
  const inverted = percentile(0.5) < 120
  const range = Math.max(25, high - low)
  for (let i = 0; i < data.length; i += 4) {
    const value = Math.max(0, Math.min(255, 255 * (data[i] - low) / range))
    data[i] = data[i + 1] = data[i + 2] = inverted ? 255 - value : value
  }
  context.putImageData(pixels, 0, 0)
}

const wordCount = (page: Page) => page.text.match(/[\p{L}\p{N}]{2,}/gu)?.length ?? 0

function quality(page: Page) {
  const words = wordCount(page)
  return words ? page.confidence + Math.min(25, 7 * Math.log2(1 + words)) : 0
}

export async function recognizePhotos(files: Blob[], options: {
  signal: AbortSignal
  progress: (index: number, percent: number | null) => void
}): Promise<TextResult[]> {
  const { signal, progress } = options
  const { createWorker, OEM, PSM } = await import('tesseract.js')
  signal.throwIfAborted()
  const absolute = (path: string) => new URL(asset(path), document.baseURI).href
  let index = 0
  let retry = false
  let failWorker: (problem: unknown) => void = () => {}
  const fatal = new Promise<never>((_resolve, reject) => { failWorker = reject })
  const opening = createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: absolute('ocr/worker.min.js'),
    corePath: absolute('ocr/tesseract-core-lstm.wasm.js'),
    langPath: absolute('ocr'),
    cacheMethod: 'none',
    logger: message => {
      if (signal.aborted || message.status !== 'recognizing text') return
      progress(index, Math.round(retry ? 72 + 27 * message.progress : 72 * message.progress))
    },
    errorHandler: problem => failWorker(problem),
  })
  const stop = () => failWorker(signal.reason)
  signal.addEventListener('abort', stop, { once: true })
  try {
    const worker = await Promise.race([opening, fatal])
    let currentMode: typeof PSM.AUTO | typeof PSM.SPARSE_TEXT | undefined
    async function read(surface: HTMLCanvasElement, mode: typeof PSM.AUTO | typeof PSM.SPARSE_TEXT) {
      signal.throwIfAborted()
      if (currentMode !== mode) {
        await Promise.race([worker.setParameters({ tessedit_pageseg_mode: mode }), fatal])
        currentMode = mode
      }
      return (await Promise.race([worker.recognize(surface, { rotateAuto: true }, { blocks: true }), fatal])).data
    }

    const results: TextResult[] = []
    for (const file of files) {
      signal.throwIfAborted()
      retry = false
      progress(index, null)
      let input: ReturnType<typeof drawRotated>
      try {
        input = drawRotated(await loadImage(file), 0, 2900, 1400)
      } catch {
        results.push({ text: '', parts: [], unreadable: true })
        index++
        continue
      }
      let page = await read(input.surface, PSM.AUTO)
      if (page.confidence < 86 || wordCount(page) < 4) {
        retry = true
        progress(index, 72)
        enhanceContrast(input.surface, input.context)
        const enhanced = await read(input.surface, PSM.SPARSE_TEXT)
        if (quality(enhanced) > quality(page) + 2) page = enhanced
      }
      const parts = organizePage(page)
      results.push({ text: partsToText(parts), parts, unreadable: !parts.length })
      progress(index, 100)
      index++
    }
    return results
  } finally {
    signal.removeEventListener('abort', stop)
    void opening.then(worker => worker.terminate()).catch(() => {})
  }
}
