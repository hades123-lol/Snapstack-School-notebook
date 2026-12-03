import { drawRotated } from './image'

type ScanImage = ReturnType<typeof drawRotated>
const gray = (data: Uint8ClampedArray, i: number) => Math.round((77 * data[i] + 150 * data[i + 1] + 29 * data[i + 2]) / 256)

export function sampleLighting(surface: HTMLCanvasElement) {
  const sample = document.createElement('canvas')
  sample.width = 64
  sample.height = 64
  const context = sample.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Image processing is unavailable on this device.')
  context.drawImage(surface, 0, 0, sample.width, sample.height)
  const data = context.getImageData(0, 0, sample.width, sample.height).data
  const tones = Array.from({ length: data.length / 4 }, (_, i) => gray(data, i * 4))
  const sorted = [...tones].sort((a, b) => a - b)
  const middle = sorted[Math.floor(sorted.length / 2)]
  const spread = sorted[Math.floor(sorted.length * .9)] - sorted[Math.floor(sorted.length * .1)]
  return { tones, size: sample.width, dark: middle < 120, uneven: spread > 50 }
}

type Lighting = ReturnType<typeof sampleLighting>

function estimateBackground({ tones, size, dark }: Lighting) {
  return tones.map((_tone, i) => {
    const x = i % size
    const y = Math.floor(i / size)
    let total = 0
    let count = 0
    for (let row = Math.max(0, y - 4); row <= Math.min(size - 1, y + 4); row++) {
      for (let col = Math.max(0, x - 4); col <= Math.min(size - 1, x + 4); col++) {
        const value = tones[row * size + col]
        total += dark ? 255 - value : value
        count++
      }
    }
    return total / count
  })
}

export function flattenLighting({ surface, context }: ScanImage, lighting: Lighting) {
  const { width, height } = surface
  const pixels = context.getImageData(0, 0, width, height)
  const { data } = pixels
  const { size, dark } = lighting
  const background = estimateBackground(lighting)
  const sampleAxis = (length: number) => Array.from({ length }, (_, i) => {
    const at = Math.max(0, Math.min(size - 1, (i + .5) * size / length - .5))
    const start = Math.floor(at)
    return { start, end: Math.min(size - 1, start + 1), fraction: at - start }
  })
  const columns = sampleAxis(width)
  const rows = sampleAxis(height)
  for (let y = 0; y < height; y++) {
    const row = rows[y]
    const top = row.start * size
    const bottom = row.end * size
    for (let x = 0; x < width; x++) {
      const col = columns[x]
      const upper = background[top + col.start] * (1 - col.fraction) + background[top + col.end] * col.fraction
      const lower = background[bottom + col.start] * (1 - col.fraction) + background[bottom + col.end] * col.fraction
      const local = upper * (1 - row.fraction) + lower * row.fraction
      const i = (y * width + x) * 4
      const value = gray(data, i)
      const ink = local - (dark ? 255 - value : value)
      const gain = 4 + 200 / Math.max(36, local)
      data[i] = data[i + 1] = data[i + 2] = 245 - Math.max(0, ink - 2) * gain
    }
  }
  context.putImageData(pixels, 0, 0)
}
