import { createWorker, OEM, PSM } from 'tesseract.js'
import { drawRotated, loadImage } from '../../src/image'
import * as P from '../../src/scanPrep'

let worker: Awaited<ReturnType<typeof createWorker>> | undefined
const abs = (p: string) => new URL(p, document.baseURI).href
async function get() {
  worker ??= await createWorker('eng', OEM.LSTM_ONLY, { workerPath: abs('ocr/worker.min.js'), corePath: abs('ocr/tesseract-core-lstm.wasm.js'), langPath: abs('ocr'), cacheMethod: 'none' })
  return worker
}
export async function variant(b64: string, name: string, extra: Record<string, string> = {}) {
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
  const image = await loadImage(new File([bytes], 'x.jpg', { type: 'image/jpeg' }))
  let { surface } = drawRotated(image, 0, 2900, 1600)
  const t0 = performance.now()
  const w = await get()
  await w.setParameters({ tessedit_pageseg_mode: PSM.AUTO, ...extra })
  let g = P.toGray(surface)
  const dark = P.isDarkPage(g)
  if (dark) g = P.invert(g)
  const angle = name.includes('deskew') ? P.skewAngle(g) : 0
  if (name === 'base') { /* untouched */ }
  else {
    if (angle) { surface = P.rotateCanvas(P.fromGray(g), angle, '#fff'); g = P.toGray(surface) }
    const gm = name.match(/g(\d+)/)
    if (name.includes('flat')) g = P.stretch(P.flatten(g, 40, gm ? Number(gm[1]) / 100 : .12))
    if (name.includes('pipe')) { g = P.unsharp(P.stretch(P.flatten(g, Math.max(26, Math.min(70, Math.round(surface.height / 28))))), 1.5, .5) }
    if (name.includes('xs')) g = P.unsharp(g, 3, 1.6)
    if (name.includes('sharp')) g = P.unsharp(g, 2, 1.1)
    if (name.includes('sauv')) g = P.sauvola(g, 41, .2)
    if (name.includes('soft')) g = P.blur(g, 1, 1)
    surface = P.fromGray(g)
    if (name.includes('x1.5')) surface = P.scaleCanvas(surface, 1.5)
    if (name.includes('x2')) surface = P.scaleCanvas(surface, 2)
  }
  const out = (await w.recognize(surface, { rotateAuto: false }, { blocks: true })).data
  return { url: surface.toDataURL('image/png'), text: out.text.replace(/\n+/g, ' | '), conf: out.confidence, ms: performance.now() - t0, angle, dark }
}
