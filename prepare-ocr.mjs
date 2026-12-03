import { copyFile, mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const fromTesseract = createRequire(require.resolve('tesseract.js'))
const directory = fileURLToPath(new URL('../public/ocr', import.meta.url))
const core = dirname(fromTesseract.resolve('tesseract.js-core'))
const worker = resolve(dirname(require.resolve('tesseract.js')), '../dist')
const english = dirname(require.resolve('@tesseract.js-data/eng'))

await mkdir(directory, { recursive: true })
await Promise.all([
  copyFile(resolve(worker, 'worker.min.js'), resolve(directory, 'worker.min.js')),
  copyFile(resolve(worker, 'worker.min.js.LICENSE.txt'), resolve(directory, 'worker.min.js.LICENSE.txt')),
  copyFile(resolve(core, 'tesseract-core-lstm.wasm.js'), resolve(directory, 'tesseract-core-lstm.wasm.js')),
  copyFile(resolve(core, 'LICENSE'), resolve(directory, 'TESSERACT-LICENSE.txt')),
  copyFile(resolve(english, '4.0.0_best_int/eng.traineddata.gz'), resolve(directory, 'eng.traineddata.gz')),
])
