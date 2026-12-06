import { flatten, fromGray, sauvola, stretch, toGray } from './scanPrep'
export type Point = { x: number; y: number }
export type Filter = 'original' | 'enhance' | 'grayscale' | 'bw'

export const fullPage = (): Point[] => [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]

export function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const image = new Image()
    image.onload = () => { URL.revokeObjectURL(url); resolve(image) }
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This image could not be opened. Try a JPEG, PNG, or WebP.')) }
    image.src = url
  })
}

function canvas(width: number, height: number) {
  const surface = document.createElement('canvas')
  surface.width = width
  surface.height = height
  const context = surface.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Image editing is unavailable on this device.')
  return { surface, context }
}

export function drawRotated(image: HTMLImageElement, quarterTurns: number, limit = 1800, minimum = 0) {
  const longest = Math.max(image.naturalWidth, image.naturalHeight)
  const ratio = Math.min(limit / longest, Math.max(1, minimum / longest))
  const width = Math.max(1, Math.round(image.naturalWidth * ratio))
  const height = Math.max(1, Math.round(image.naturalHeight * ratio))
  const sideways = quarterTurns % 2 !== 0
  const result = canvas(sideways ? height : width, sideways ? width : height)
  const { surface, context } = result
  context.fillStyle = '#fff'
  context.fillRect(0, 0, surface.width, surface.height)
  context.translate(surface.width / 2, surface.height / 2)
  context.rotate(quarterTurns * Math.PI / 2)
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, -width / 2, -height / 2, width, height)
  return result
}

function cropMapping([a, b, c, d]: Point[]) {
  const sx = a.x - b.x + c.x - d.x
  const sy = a.y - b.y + c.y - d.y
  const dx1 = b.x - c.x
  const dx2 = d.x - c.x
  const dy1 = b.y - c.y
  const dy2 = d.y - c.y
  const determinant = dx1 * dy2 - dx2 * dy1
  if (Math.abs(determinant) < 0.002) throw new Error('Leave more space between the crop corners.')
  const g = (sx * dy2 - dx2 * sy) / determinant
  const h = (dx1 * sy - sx * dy1) / determinant
  if (Math.min(1 + g, 1 + h, 1 + g + h) <= 0.02) throw new Error('Move the crop corners so the page does not cross itself.')
  return {
    g, h, ax: b.x - a.x + g * b.x, bx: d.x - a.x + h * d.x, cx: a.x,
    ay: b.y - a.y + g * b.y, by: d.y - a.y + h * d.y, cy: a.y,
  }
}

export function canvasBlob(surface: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    surface.toBlob(blob => blob ? resolve(blob) : reject(new Error('The page could not be encoded.')), 'image/jpeg', quality)
  })
}

export async function processPage(image: HTMLImageElement, rotation: number, points: Point[], filter: Filter, limit = 1800) {
  const { surface, context } = drawRotated(image, rotation, limit)
  const { width, height } = surface
  const source = context.getImageData(0, 0, width, height).data
  const distance = (a: Point, b: Point) => Math.hypot((a.x - b.x) * width, (a.y - b.y) * height)
  const [a, b, c, d] = points
  const outputWidth = Math.min(limit, Math.round(Math.max(distance(a, b), distance(d, c))))
  const outputHeight = Math.min(limit, Math.round(Math.max(distance(a, d), distance(b, c))))
  if (outputWidth < 8 || outputHeight < 8) throw new Error('The selected crop is too small.')
  const map = cropMapping(points)
  const target = canvas(outputWidth, outputHeight)
  const pixels = target.context.createImageData(outputWidth, outputHeight)
  for (let y = 0; y < outputHeight; y++) {
    const v = y / (outputHeight - 1)
    for (let x = 0; x < outputWidth; x++) {
      const u = x / (outputWidth - 1)
      const denominator = 1 + map.g * u + map.h * v
      const px = Math.max(0, Math.min(width - 1, (map.ax * u + map.bx * v + map.cx) / denominator * (width - 1)))
      const py = Math.max(0, Math.min(height - 1, (map.ay * u + map.by * v + map.cy) / denominator * (height - 1)))
      const left = Math.floor(px)
      const top = Math.floor(py)
      const right = Math.min(left + 1, width - 1)
      const bottom = Math.min(top + 1, height - 1)
      const fx = px - left
      const fy = py - top
      const i = (y * outputWidth + x) * 4
      for (let channel = 0; channel < 3; channel++) {
        const upper = source[(top * width + left) * 4 + channel] * (1 - fx) + source[(top * width + right) * 4 + channel] * fx
        const lower = source[(bottom * width + left) * 4 + channel] * (1 - fx) + source[(bottom * width + right) * 4 + channel] * fx
        pixels.data[i + channel] = upper * (1 - fy) + lower * fy
      }
      if (filter === 'grayscale') {
        const luminance = 0.299 * pixels.data[i] + 0.587 * pixels.data[i + 1] + 0.114 * pixels.data[i + 2]
        const value = luminance
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value
      }
      pixels.data[i + 3] = 255
    }
  }
  target.context.putImageData(pixels, 0, 0)
  if (filter === 'enhance' || filter === 'bw') {
    const height = target.surface.height
    const text = Math.max(10, Math.round(Math.min(target.surface.width, height) / 38))
    const gray = toGray(target.surface)
    const flat = stretch(flatten(gray, text))
    return canvasBlob(fromGray(filter === 'bw' ? sauvola(flat, Math.max(15, text * 2 + 1)) : flat), 0.91)
  }
  return canvasBlob(target.surface, 0.91)
}

