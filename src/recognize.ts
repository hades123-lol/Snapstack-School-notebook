import type { Page } from 'tesseract.js'
import { drawRotated, loadImage } from './image'
import { flattenLighting, sampleLighting } from './scanLighting'
import { organizePage, partsToText, type ScanPart } from './scanLayout'
import { removeTableRules } from './scanRules'
import { pageWords } from './ocrCleanup'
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
  const words = pageWords(page)
  const reliable = words.filter(word => word.confidence >= 65 && /[\p{L}\p{N}]{2,}/u.test(word.text)).length
  const total = wordCount(page)
  return total ? .8 * page.confidence + 13 * Math.log2(1 + reliable) : 0
}

export async function recognizePhotos(files: Blob[], options: {
  signal: AbortSignal
  thorough?: boolean
  forceTable?: boolean
  progress: (index: number, percent: number | null) => void
}): Promise<TextResult[]> {
  const { signal, progress, thorough = false, forceTable = false } = options
  const { createWorker, OEM, PSM } = await import('tesseract.js')
  signal.throwIfAborted()
  const absolute = (path: string) => new URL(asset(path), document.baseURI).href
  let index = 0
  let pass = 0
  let failWorker: (problem: unknown) => void = () => {}
  const fatal = new Promise<never>((_resolve, reject) => { failWorker = reject })
  const opening = createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: absolute('ocr/worker.min.js'),
    corePath: absolute('ocr/tesseract-core-lstm.wasm.js'),
    langPath: absolute('ocr'),
    cacheMethod: 'none',
    logger: message => {
      if (signal.aborted || message.status !== 'recognizing text') return
      const marks = [0, 55, 82, 99]
      progress(index, Math.round(marks[pass] + (marks[pass + 1] - marks[pass]) * message.progress))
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
      pass = 0
      progress(index, null)
      let image: HTMLImageElement
      try {
        image = await loadImage(file)
      } catch {
        results.push({ text: '', parts: [], unreadable: true })
        index++
        continue
      }
      signal.throwIfAborted()
      const input = drawRotated(image, 0, 2900, 1600)
      const lighting = sampleLighting(input.surface)
      let page = await read(input.surface, PSM.AUTO)
      const readings = [page]
      const ruled = removeTableRules(input.surface, input.context)
      const initialLayout = organizePage(page, [], forceTable)
      const hasTable = initialLayout.some(part => part.style === 'table')
      if (ruled || thorough || pageWords(page).some(word => word.confidence < 68) || lighting.dark || lighting.uneven || page.confidence < 88 || wordCount(page) < 4) {
        pass = 1
        progress(index, 55)
        if (!ruled) flattenLighting(input, lighting)
        const flattened = await read(input.surface, PSM.AUTO)
        readings.push(flattened)
        if (quality(flattened) > quality(page) + 1) page = flattened
      }
      if (ruled || hasTable || thorough || page.confidence < 80 || wordCount(page) < 4) {
        pass = 2
        progress(index, 82)
        const contrast = ruled ? input : drawRotated(image, 0, 2900, 1600)
        if (!ruled) enhanceContrast(contrast.surface, contrast.context)
        const sparse = await read(contrast.surface, PSM.SPARSE_TEXT)
        readings.push(sparse)
        if (quality(sparse) > quality(page) + 3) page = sparse
      }
      const tableCells = (parts: ScanPart[]) => parts.reduce((total, part) =>
        part.style === 'table' ? total + part.text.split(/[\t\n]/u).filter(Boolean).length : total, 0)
      let parts = organizePage(page, readings.filter(reading => reading !== page), forceTable || ruled)
      for (const alternate of readings.filter(reading => reading !== page)) {
        if (quality(alternate) < quality(page) - 12) continue
        const layout = organizePage(alternate, readings.filter(reading => reading !== alternate), forceTable || ruled)
        if (tableCells(layout) > tableCells(parts)) parts = layout
      }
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
