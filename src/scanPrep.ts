// Image preparation for text recognition: shadow removal, deskew, sharpening and scale control.
// All work happens on the device with plain canvas pixels.

export type Gray = { w: number; h: number; d: Float32Array }

export function toGray(surface: HTMLCanvasElement): Gray {
  const context = surface.getContext('2d', { willReadFrequently: true })!
  const { width: w, height: h } = surface
  const px = context.getImageData(0, 0, w, h).data
  const d = new Float32Array(w * h)
  for (let i = 0, j = 0; j < d.length; i += 4, j++) d[j] = .299 * px[i] + .587 * px[i + 1] + .114 * px[i + 2]
  return { w, h, d }
}

export function fromGray(g: Gray): HTMLCanvasElement {
  const surface = document.createElement('canvas')
  surface.width = g.w
  surface.height = g.h
  const context = surface.getContext('2d', { willReadFrequently: true })!
  const out = context.createImageData(g.w, g.h)
  for (let i = 0, j = 0; j < g.d.length; i += 4, j++) {
    const v = g.d[j] < 0 ? 0 : g.d[j] > 255 ? 255 : g.d[j]
    out.data[i] = out.data[i + 1] = out.data[i + 2] = v
    out.data[i + 3] = 255
  }
  context.putImageData(out, 0, 0)
  return surface
}

function downscale(g: Gray, factor: number): Gray {
  const w = Math.max(1, Math.floor(g.w / factor))
  const h = Math.max(1, Math.floor(g.h / factor))
  const d = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0
      let count = 0
      for (let yy = y * factor; yy < Math.min(g.h, (y + 1) * factor); yy++) {
        for (let xx = x * factor; xx < Math.min(g.w, (x + 1) * factor); xx++) { sum += g.d[yy * g.w + xx]; count++ }
      }
      d[y * w + x] = sum / count
    }
  }
  return { w, h, d }
}

function upsample(g: Gray, w: number, h: number): Gray {
  const d = new Float32Array(w * h)
  const sx = g.w / w
  const sy = g.h / h
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(g.h - 1, (y + .5) * sy - .5))
    const y0 = Math.floor(fy)
    const y1 = Math.min(g.h - 1, y0 + 1)
    const ty = fy - y0
    for (let x = 0; x < w; x++) {
      const fx = Math.max(0, Math.min(g.w - 1, (x + .5) * sx - .5))
      const x0 = Math.floor(fx)
      const x1 = Math.min(g.w - 1, x0 + 1)
      const tx = fx - x0
      const top = g.d[y0 * g.w + x0] * (1 - tx) + g.d[y0 * g.w + x1] * tx
      const bottom = g.d[y1 * g.w + x0] * (1 - tx) + g.d[y1 * g.w + x1] * tx
      d[y * w + x] = top * (1 - ty) + bottom * ty
    }
  }
  return { w, h, d }
}

function boxBlurPass(src: Float32Array, dst: Float32Array, w: number, h: number, r: number, horizontal: boolean) {
  const length = horizontal ? w : h
  const lines = horizontal ? h : w
  const stride = horizontal ? 1 : w
  const step = horizontal ? w : 1
  const size = 2 * r + 1
  for (let line = 0; line < lines; line++) {
    const base = line * step
    let sum = 0
    for (let i = -r; i <= r; i++) sum += src[base + Math.min(length - 1, Math.max(0, i)) * stride]
    for (let i = 0; i < length; i++) {
      dst[base + i * stride] = sum / size
      sum += src[base + Math.min(length - 1, i + r + 1) * stride] - src[base + Math.max(0, i - r) * stride]
    }
  }
}

export function blur(g: Gray, radius: number, passes = 2): Gray {
  const r = Math.round(radius)
  if (r < 1) return g
  let a: Float32Array = g.d
  let b: Float32Array = new Float32Array(a.length)
  for (let i = 0; i < passes; i++) {
    boxBlurPass(a, b, g.w, g.h, r, true);[a, b] = [b, a]
    boxBlurPass(a, b, g.w, g.h, r, false);[a, b] = [b, a]
  }
  return { w: g.w, h: g.h, d: a === g.d ? new Float32Array(a) : a }
}

function extremePass(src: Float32Array, dst: Float32Array, w: number, h: number, r: number, horizontal: boolean, max: boolean) {
  const length = horizontal ? w : h
  const lines = horizontal ? h : w
  const stride = horizontal ? 1 : w
  const step = horizontal ? w : 1
  const queue = new Int32Array(length)
  for (let line = 0; line < lines; line++) {
    const base = line * step
    let head = 0
    let tail = 0
    let next = 0
    for (let i = 0; i < length; i++) {
      const limit = Math.min(length - 1, i + r)
      while (next <= limit) {
        const value = src[base + next * stride]
        while (tail > head && (max ? src[base + queue[tail - 1] * stride] <= value : src[base + queue[tail - 1] * stride] >= value)) tail--
        queue[tail++] = next++
      }
      while (queue[head] < i - r) head++
      dst[base + i * stride] = src[base + queue[head] * stride]
    }
  }
}

function extreme(g: Gray, r: number, max: boolean): Gray {
  const a = new Float32Array(g.d.length)
  const b = new Float32Array(g.d.length)
  extremePass(g.d, a, g.w, g.h, r, true, max)
  extremePass(a, b, g.w, g.h, r, false, max)
  return { w: g.w, h: g.h, d: b }
}

/** Estimate the paper (or slide background) brightness, ignoring thin ink strokes. */
export function estimateBackground(g: Gray, textHeight: number): Gray {
  const factor = Math.max(2, Math.round(textHeight / 9))
  const small = downscale(g, factor)
  const radius = Math.max(2, Math.round(textHeight * 1.1 / factor))
  const closed = extreme(extreme(small, radius, true), radius, false)
  return upsample(blur(closed, Math.max(1, Math.round(radius / 2)), 2), g.w, g.h)
}

export function percentile(d: Float32Array, fraction: number) {
  const bins = new Uint32Array(256)
  for (let i = 0; i < d.length; i++) bins[Math.max(0, Math.min(255, Math.round(d[i])))]++
  let count = 0
  const target = d.length * fraction
  for (let v = 0; v < 256; v++) { count += bins[v]; if (count >= target) return v }
  return 255
}

export function isDarkPage(g: Gray) {
  const small = downscale(g, Math.max(1, Math.round(g.w / 200)))
  return percentile(small.d, .5) < 118 && percentile(small.d, .9) < 140
}

export function invert(g: Gray): Gray {
  const d = new Float32Array(g.d.length)
  for (let i = 0; i < d.length; i++) d[i] = 255 - g.d[i]
  return { w: g.w, h: g.h, d }
}

/** Divide out the background so shadows, glare and paper tint disappear. */
export function flatten(g: Gray, textHeight: number, gamma = .12): Gray {
  const bg = estimateBackground(g, textHeight)
  const d = new Float32Array(g.d.length)
  for (let i = 0; i < d.length; i++) {
    const ratio = g.d[i] / Math.max(24, bg.d[i])
    d[i] = 255 * Math.min(1.04, ratio) ** (1 + gamma)
  }
  return { w: g.w, h: g.h, d }
}

export function stretch(g: Gray, low = .004, high = .55): Gray {
  const a = percentile(g.d, low)
  const b = Math.max(a + 40, Math.min(250, percentile(g.d, high) + 40))
  const d = new Float32Array(g.d.length)
  for (let i = 0; i < d.length; i++) d[i] = Math.max(0, Math.min(255, (g.d[i] - a) * 255 / (b - a)))
  return { w: g.w, h: g.h, d }
}

export function unsharp(g: Gray, radius: number, amount: number): Gray {
  const soft = blur(g, radius, 2)
  const d = new Float32Array(g.d.length)
  for (let i = 0; i < d.length; i++) d[i] = g.d[i] + amount * (g.d[i] - soft.d[i])
  return { w: g.w, h: g.h, d }
}

/** Sauvola local threshold. Returns 0 for ink and 255 for paper. */
export function sauvola(g: Gray, window: number, k = .22): Gray {
  const { w, h } = g
  const sum = new Float64Array((w + 1) * (h + 1))
  const squares = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    let rowSquares = 0
    for (let x = 0; x < w; x++) {
      const v = g.d[y * w + x]
      row += v
      rowSquares += v * v
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row
      squares[(y + 1) * (w + 1) + x + 1] = squares[y * (w + 1) + x + 1] + rowSquares
    }
  }
  const half = Math.max(2, Math.floor(window / 2))
  const d = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - half)
    const y1 = Math.min(h, y + half + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - half)
      const x1 = Math.min(w, x + half + 1)
      const area = (x1 - x0) * (y1 - y0)
      const s = sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]
      const q = squares[y1 * (w + 1) + x1] - squares[y0 * (w + 1) + x1] - squares[y1 * (w + 1) + x0] + squares[y0 * (w + 1) + x0]
      const mean = s / area
      const deviation = Math.sqrt(Math.max(0, q / area - mean * mean))
      d[y * w + x] = g.d[y * w + x] > mean * (1 + k * (deviation / 128 - 1)) ? 255 : 0
    }
  }
  return { w, h, d }
}

/** Find the small rotation (degrees, positive = clockwise) that makes text lines horizontal. */
export function skewAngle(g: Gray): number {
  const small = downscale(g, Math.max(1, Math.round(g.w / 700)))
  const bg = estimateBackground(small, 14)
  const xs: number[] = []
  const ys: number[] = []
  for (let y = 0; y < small.h; y++) {
    for (let x = 0; x < small.w; x++) {
      const i = y * small.w + x
      if (small.d[i] < bg.d[i] * .78) { xs.push(x - small.w / 2); ys.push(y - small.h / 2) }
    }
  }
  if (xs.length < 400 || xs.length > small.w * small.h * .6) return 0
  const bins = Math.ceil(Math.hypot(small.w, small.h)) + 4
  const score = (degrees: number) => {
    const radians = degrees * Math.PI / 180
    const sin = Math.sin(radians)
    const cos = Math.cos(radians)
    const histogram = new Float32Array(bins)
    for (let i = 0; i < xs.length; i++) histogram[Math.round(ys[i] * cos - xs[i] * sin + bins / 2)]++
    let total = 0
    for (let i = 1; i < bins; i++) { const diff = histogram[i] - histogram[i - 1]; total += diff * diff }
    return total
  }
  let best = 0
  let bestScore = score(0)
  for (let degrees = -10; degrees <= 10; degrees += 1) {
    const value = score(degrees)
    if (value > bestScore) { bestScore = value; best = degrees }
  }
  for (let degrees = best - .9; degrees <= best + .9; degrees += .15) {
    const value = score(degrees)
    if (value > bestScore) { bestScore = value; best = degrees }
  }
  return Math.abs(best) < .35 ? 0 : best
}

export function rotateCanvas(surface: HTMLCanvasElement, degrees: number, fill = '#fff'): HTMLCanvasElement {
  const radians = degrees * Math.PI / 180
  const w = surface.width
  const h = surface.height
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const context = out.getContext('2d', { willReadFrequently: true })!
  context.fillStyle = fill
  context.fillRect(0, 0, w, h)
  context.translate(w / 2, h / 2)
  context.rotate(-radians)
  context.imageSmoothingQuality = 'high'
  context.drawImage(surface, -w / 2, -h / 2)
  return out
}

export function scaleCanvas(surface: HTMLCanvasElement, factor: number): HTMLCanvasElement {
  const out = document.createElement('canvas')
  out.width = Math.max(1, Math.round(surface.width * factor))
  out.height = Math.max(1, Math.round(surface.height * factor))
  const context = out.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  context.drawImage(surface, 0, 0, out.width, out.height)
  return out
}

/** Bounding box of the ink on a page as fractions (0..1), or undefined if the page looks blank. */
export function inkBounds(surface: HTMLCanvasElement) {
  const g = toGray(surface)
  const small = downscale(g, Math.max(1, Math.round(g.w / 420)))
  const dark = isDarkPage(small)
  const work = dark ? invert(small) : small
  const bg = estimateBackground(work, 12)
  let x0 = work.w, y0 = work.h, x1 = -1, y1 = -1, count = 0
  const rows = new Uint16Array(work.h)
  const cols = new Uint16Array(work.w)
  for (let y = 0; y < work.h; y++) {
    for (let x = 0; x < work.w; x++) {
      if (work.d[y * work.w + x] < bg.d[y * work.w + x] * .74) { rows[y]++; cols[x]++; count++ }
    }
  }
  if (count < 60) return undefined
  const minRow = Math.max(2, work.w * .006)
  const minCol = Math.max(2, work.h * .006)
  for (let y = 0; y < work.h; y++) if (rows[y] >= minRow) { y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  for (let x = 0; x < work.w; x++) if (cols[x] >= minCol) { x0 = Math.min(x0, x); x1 = Math.max(x1, x) }
  if (x1 < 0 || y1 < 0) return undefined
  return { x0: x0 / work.w, y0: y0 / work.h, x1: (x1 + 1) / work.w, y1: (y1 + 1) / work.h }
}

/** How much the paper brightness changes across the photo (0 = even, 1 = very uneven). */
export function unevenness(g: Gray) {
  const small = downscale(g, Math.max(2, Math.round(g.w / 160)))
  const bg = estimateBackground(small, 10)
  const low = percentile(bg.d, .06)
  const high = Math.max(1, percentile(bg.d, .94))
  return Math.max(0, 1 - low / high)
}
