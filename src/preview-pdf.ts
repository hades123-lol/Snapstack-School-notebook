import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = worker

export async function renderPreview(blob: Blob, onPages: (pages: string[]) => void, onTotal: (count: number) => void) {
  const loading = getDocument({ data: new Uint8Array(await blob.arrayBuffer()), useSystemFonts: true })
  try {
    const pdf = await loading.promise
    const previews: string[] = []
    for (let page = 1; page <= pdf.numPages; page++) {
      const source = await pdf.getPage(page)
      const surface = document.createElement('canvas')
      const viewport = source.getViewport({ scale: 0.7 })
      surface.width = Math.ceil(viewport.width)
      surface.height = Math.ceil(viewport.height)
      await source.render({ canvas: surface, viewport }).promise
      previews.push(surface.toDataURL('image/webp', 0.85))
      source.cleanup()
    }
    onPages(previews)
    onTotal(pdf.numPages)
  } finally {
    await loading.destroy()
  }
}

/** One PNG per page, at a size that reads well on a phone. */
export async function renderPngs(blob: Blob): Promise<Blob[]> {
  const loading = getDocument({ data: new Uint8Array(await blob.arrayBuffer()), useSystemFonts: true })
  try {
    const pdf = await loading.promise
    const images: Blob[] = []
    for (let page = 1; page <= pdf.numPages; page++) {
      const source = await pdf.getPage(page)
      const surface = document.createElement('canvas')
      const viewport = source.getViewport({ scale: 2 })
      surface.width = Math.ceil(viewport.width)
      surface.height = Math.ceil(viewport.height)
      await source.render({ canvas: surface, viewport }).promise
      images.push(await new Promise<Blob>((resolve, reject) => surface.toBlob(result => result ? resolve(result) : reject(new Error('Image failed')), 'image/png')))
      source.cleanup()
    }
    return images
  } finally {
    await loading.destroy()
  }
}
