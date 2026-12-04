import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const directory = fileURLToPath(new URL('../public/paddle/v1', import.meta.url))
const sdk = dirname(fileURLToPath(import.meta.resolve('@paddleocr/paddleocr-js')))
const models = 'https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/'
const runtime = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.24.3/dist/'
const downloads = [
  ['PP-OCRv5_mobile_det.tar', models + 'PP-OCRv5_mobile_det_onnx_infer.tar', '781056046c9ed77a15c94681605db6a0f62317c2e9cce6931c71da2478d4bc30'],
  ['PP-OCRv5_mobile_rec.tar', models + 'PP-OCRv5_mobile_rec_onnx_infer.tar', 'f7e792bc836f36e7ef895ad47c426d75b0b75b1650caa6d63fe9418441ffba8c'],
  ['ort-wasm-simd-threaded.jsep.mjs', runtime + 'ort-wasm-simd-threaded.jsep.mjs', '9a99acd12acc495184c9ea4d458ac9424f8180aacfbc7b8371ed64f9351e4a81'],
  ['ort-wasm-simd-threaded.jsep.wasm', runtime + 'ort-wasm-simd-threaded.jsep.wasm', '2e0a3d0e3f6b7c13ecfaba38c13691fd19c9ed470e72f9d7d8416ca59ab6dbcd'],
]
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
await mkdir(directory, { recursive: true })
const worker = (await readdir(join(sdk, 'assets'))).find(name => /^worker-entry-.*\.js$/.test(name))
if (!worker) throw new Error('PaddleOCR browser worker was not found.')
await copyFile(join(sdk, 'assets', worker), join(directory, 'worker.js'))
await Promise.all(downloads.map(async ([name, url, expected]) => {
  const path = join(directory, name)
  const existing = await readFile(path).catch(error => { if (error.code !== 'ENOENT') throw error })
  if (existing && hash(existing) === expected) return
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) })
  if (!response.ok) throw new Error('Could not download OCR asset ' + name + ' (' + response.status + ')')
  const bytes = Buffer.from(await response.arrayBuffer())
  if (hash(bytes) !== expected) throw new Error('OCR asset did not match its locked checksum: ' + name)
  await writeFile(path, bytes)
}))
