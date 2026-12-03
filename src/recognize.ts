import { canvasBlob, drawRotated, loadImage } from './image'
import { asset } from './ui'

export type TextResult = { text: string; unreadable: boolean }

export async function recognizePhotos(files: Blob[], options: {
  signal: AbortSignal
  progress: (index: number, percent: number | null) => void
}): Promise<TextResult[]> {
  const { signal, progress } = options
  const { createWorker, OEM, PSM } = await import('tesseract.js')
  signal.throwIfAborted()
  const absolute = (path: string) => new URL(asset(path), document.baseURI).href
  let index = 0
  let failWorker: (problem: unknown) => void = () => {}
  const fatal = new Promise<never>((_resolve, reject) => { failWorker = reject })
  const opening = createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: absolute('ocr/worker.min.js'),
    corePath: absolute('ocr/tesseract-core-lstm.wasm.js'),
    langPath: absolute('ocr'),
    cacheMethod: 'none',
    logger: message => {
      if (!signal.aborted && message.status === 'recognizing text') progress(index, Math.round(message.progress * 100))
    },
    errorHandler: problem => failWorker(problem),
  })
  const stop = () => failWorker(signal.reason)
  signal.addEventListener('abort', stop, { once: true })
  try {
    const worker = await Promise.race([opening, fatal])
    await Promise.race([worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO }), fatal])
    const results: TextResult[] = []
    for (const file of files) {
      signal.throwIfAborted()
      progress(index, null)
      let input: Blob
      try {
        const image = await loadImage(file)
        input = await canvasBlob(drawRotated(image, 0, 2600).surface, 0.95)
      } catch {
        results.push({ text: '', unreadable: true })
        index++
        continue
      }
      signal.throwIfAborted()
      const result = await Promise.race([worker.recognize(input), fatal])
      const text = result.data.text.trim()
      results.push({ text, unreadable: !/[\p{L}\p{N}]/u.test(text) })
      index++
    }
    return results
  } finally {
    signal.removeEventListener('abort', stop)
    void opening.then(worker => worker.terminate()).catch(() => {})
  }
}

