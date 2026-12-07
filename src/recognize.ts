import type { Page } from 'tesseract.js'
import { drawRotated, loadImage } from './image'
import { organizePage, partsToText, setLexicon, type ScanPart } from './scanLayout'
import { removeTableRules } from './scanRules'
import { recoverCells, recoverMarkers } from './scanMarkers'
import { pageWords } from './ocrCleanup'
import type { ScanLine, ScanPage } from './scanGeometry'
import { blur, flatten, fromGray, invert, isDarkPage, rotateCanvas, scaleCanvas, skewAngle, stretch, toGray, unevenness, type Gray } from './scanPrep'
import { loadSpeller } from './spell'
import { asset } from './ui'

export type ScanQuality = 'good' | 'fair' | 'poor'
export type TextResult = { text: string; parts: ScanPart[]; unreadable: boolean; quality?: ScanQuality; tips?: string[] }

type Speller = Awaited<ReturnType<typeof loadSpeller>>
const wordCount = (page: Page) => page.text.match(/[\p{L}\p{N}]{2,}/gu)?.length ?? 0

function dictionaryShare(page: Page, speller?: Speller) {
  if (!speller) return .7
  const words = pageWords(page).map(word => word.text.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')).filter(word => /^\p{L}{3,}$/u.test(word))
  if (!words.length) return .5
  return words.filter(word => speller.correct(word) || speller.correct(word.toLowerCase())).length / words.length
}

function quality(page: Page, speller?: Speller) {
  const words = pageWords(page)
  const reliable = words.filter(word => word.confidence >= 65 && /[\p{L}\p{N}]{2,}/u.test(word.text)).length
  return wordCount(page) ? .7 * page.confidence + 12 * Math.log2(1 + reliable) + 28 * dictionaryShare(page, speller) : 0
}

function lowShare(page: Page) {
  const words = pageWords(page).filter(word => /[\p{L}\p{N}]/u.test(word.text))
  return words.length ? words.filter(word => word.confidence < 68).length / words.length : 1
}

function rescale(page: Page, factor: number): Page {
  if (factor === 1) return page
  const box = (b: { x0: number; y0: number; x1: number; y1: number }) => ({ x0: b.x0 / factor, y0: b.y0 / factor, x1: b.x1 / factor, y1: b.y1 / factor })
  const scaled: ScanPage = {
    text: page.text, confidence: page.confidence, rotateRadians: page.rotateRadians,
    blocks: page.blocks?.map(block => ({
      paragraphs: block.paragraphs.map(paragraph => ({
        lines: paragraph.lines.map((line): ScanLine => ({
          text: line.text, confidence: line.confidence, bbox: box(line.bbox),
          words: line.words.map(word => ({ text: word.text, confidence: word.confidence, bbox: box(word.bbox) })),
        })),
      })),
    })) ?? null,
  }
  return scaled as unknown as Page
}

function sharpness(gray: Gray) {
  // Variance of a small Laplacian: low values mean a soft or shaky photo.
  const step = Math.max(1, Math.floor(gray.w / 500))
  let sum = 0
  let squares = 0
  let count = 0
  for (let y = step; y < gray.h - step; y += step) {
    for (let x = step; x < gray.w - step; x += step) {
      const i = y * gray.w + x
      const value = 4 * gray.d[i] - gray.d[i - step] - gray.d[i + step] - gray.d[i - step * gray.w] - gray.d[i + step * gray.w]
      sum += value
      squares += value * value
      count++
    }
  }
  const mean = sum / count
  return (squares / count - mean * mean) / Math.max(1, step * step)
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
  let marks = [0, 45, 75, 92, 100]
  let failWorker: (problem: unknown) => void = () => {}
  const fatal = new Promise<never>((_resolve, reject) => { failWorker = reject })
  const opening = createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: absolute('ocr/worker.min.js'),
    corePath: absolute('ocr/tesseract-core-lstm.wasm.js'),
    langPath: absolute('ocr'),
    cacheMethod: 'none',
    logger: message => {
      if (signal.aborted || message.status !== 'recognizing text') return
      const from = marks[Math.min(pass, marks.length - 2)]
      const to = marks[Math.min(pass + 1, marks.length - 1)]
      progress(index, Math.round(from + (to - from) * message.progress))
    },
    errorHandler: problem => failWorker(problem),
  })
  const spelling = loadSpeller().then(speller => { setLexicon(word => speller.correct(word)); return speller }).catch(() => undefined)
  const stop = () => failWorker(signal.reason)
  signal.addEventListener('abort', stop, { once: true })
  try {
    const worker = await Promise.race([opening, fatal])
    const speller = await spelling
    let currentMode: typeof PSM.AUTO | typeof PSM.SPARSE_TEXT | undefined
    async function read(surface: HTMLCanvasElement, mode: typeof PSM.AUTO | typeof PSM.SPARSE_TEXT, factor = 1) {
      signal.throwIfAborted()
      if (currentMode !== mode) {
        await Promise.race([worker.setParameters({ tessedit_pageseg_mode: mode }), fatal])
        currentMode = mode
      }
      const data = (await Promise.race([worker.recognize(surface, { rotateAuto: pass === 0 }, { blocks: true }), fatal])).data
      return rescale(data, factor)
    }

    const results: TextResult[] = []
    for (const file of files) {
      signal.throwIfAborted()
      pass = 0
      marks = [0, 45, 75, 92, 100]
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
      const tips: string[] = []
      let gray = toGray(input.surface)
      const dark = isDarkPage(gray)
      const angle = skewAngle(dark ? invert(gray) : gray)
      let surface = input.surface
      if (angle) {
        surface = rotateCanvas(surface, angle, dark ? '#000' : '#fff')
        gray = toGray(surface)
        tips.push('Straightened a tilted photo')
      }
      const uneven = unevenness(dark ? invert(gray) : gray) > .2
      const soft = sharpness(gray) < 14
      if (soft) tips.push('The photo looks blurry. Hold steady and tap to focus before taking it.')
      if (dark) tips.push('Light text on a dark background was inverted for reading')

      const first = await read(surface, PSM.AUTO)
      const readings: Page[] = [first]
      let page = first
      const ruledContext = surface.getContext('2d', { willReadFrequently: true })!
      const ruled = removeTableRules(surface, ruledContext)
      const layout = organizePage(page, [], forceTable, speller)
      const hasTable = layout.some(part => part.style === 'table')
      const good = () => page.confidence >= 91 && lowShare(page) < .06 && wordCount(page) >= 4 && dictionaryShare(page, speller) >= .88
      if (ruled || thorough || uneven || !good()) {
        pass = 1
        progress(index, 45)
        const prepared = flatten(dark ? invert(gray) : gray, Math.max(26, Math.min(70, Math.round(surface.height / 28))))
        const flat = fromGray(stretch(prepared))
        const flattened = await read(flat, PSM.AUTO)
        readings.push(flattened)
        if (quality(flattened, speller) > quality(page, speller) + 1) page = flattened
      }
      if (thorough || (!ruled && (page.confidence < 82 || lowShare(page) > .2 || wordCount(page) < 4))) {
        pass = 2
        progress(index, 75)
        const base = flatten(dark ? invert(gray) : gray, 40, .05)
        const upscaled = scaleCanvas(fromGray(blur(stretch(base), 1, 1)), gray.w < 2000 ? 1.6 : 1.25)
        const factor = upscaled.width / surface.width
        const big = await read(upscaled, PSM.AUTO, factor)
        readings.push(big)
        if (quality(big, speller) > quality(page, speller) + 2) page = big
      }
      if (thorough) {
        const second = fromGray(blur(stretch(flatten(dark ? invert(gray) : gray, 30, .06)), 1, 1))
        const extra = await read(second, PSM.AUTO)
        readings.push(extra)
        if (quality(extra, speller) > quality(page, speller) + 2) page = extra
      }
      if (ruled || hasTable || thorough || page.confidence < 72 || wordCount(page) < 4) {
        pass = 3
        progress(index, 92)
        const sparse = await read(fromGray(stretch(flatten(dark ? invert(gray) : gray, 40, .08))), PSM.SPARSE_TEXT)
        readings.push(sparse)
        if (quality(sparse, speller) > quality(page, speller) + 4) page = sparse
      }
      const tableCells = (parts: ScanPart[]) => parts.reduce((total, part) =>
        part.style === 'table' ? total + part.text.split(/[\t\n]/u).filter(Boolean).length : total, 0)
      const others = (chosen: Page) => readings.filter(reading => reading !== chosen)
      if (!forceTable && !ruled) {
        try {
          const marked = await recoverMarkers(page as unknown as ScanPage, dark ? invert(gray) : gray, async crop => {
            await Promise.race([worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE, tessedit_char_whitelist: '0123456789.)' }), fatal])
            try {
              return (await Promise.race([worker.recognize(crop), fatal])).data.text
            } finally {
              await Promise.race([worker.setParameters({ tessedit_char_whitelist: '', tessedit_pageseg_mode: PSM.AUTO }), fatal])
              currentMode = PSM.AUTO
            }
          })
          void marked
        } catch (problem) { if (signal.aborted) throw problem }
      }
      if (!ruled) {
        try {
          await recoverCells(page as unknown as ScanPage, dark ? invert(gray) : gray, forceTable, async (crop, numeric) => {
            await Promise.race([worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE, tessedit_char_whitelist: numeric ? '0123456789.,-+%' : '' }), fatal])
            try {
              return (await Promise.race([worker.recognize(crop), fatal])).data.text
            } finally {
              await Promise.race([worker.setParameters({ tessedit_char_whitelist: '', tessedit_pageseg_mode: PSM.AUTO }), fatal])
              currentMode = PSM.AUTO
            }
          })
        } catch (problem) { if (signal.aborted) throw problem }
      }
      let parts = organizePage(page, others(page), forceTable || ruled, speller)
      for (const alternate of others(page)) {
        if (quality(alternate, speller) < quality(page, speller) - 12) continue
        const alternative = organizePage(alternate, others(alternate), forceTable || ruled, speller)
        if (tableCells(alternative) > tableCells(parts)) parts = alternative
      }
      const score = quality(page, speller)
      const rating: ScanQuality = !parts.length ? 'poor' : page.confidence >= 88 && lowShare(page) < .12 ? 'good' : page.confidence >= 70 ? 'fair' : 'poor'
      if (rating === 'poor' && !tips.some(tip => tip.includes('blurry'))) tips.push('Try again in brighter, even light and crop closer to the text')
      void score
      results.push({ text: partsToText(parts), parts, unreadable: !parts.length, quality: rating, tips })
      progress(index, 100)
      index++
    }
    return results
  } finally {
    signal.removeEventListener('abort', stop)
    void opening.then(worker => worker.terminate()).catch(() => {})
  }
}
