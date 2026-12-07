import type { ScanLine, ScanPage, ScanWord } from './scanGeometry'
import type { Gray } from './scanPrep'
import { detectTable } from './detectScanTable'

/**
 * Bullets, dashes, checkboxes and list numbers sit in a narrow gutter left of the text. The OCR often
 * reads them as noise or skips them, which flattens a list into plain paragraphs. This looks at the
 * pixels in that gutter and puts the missing markers back before the page is laid out.
 */

export type DigitReader = (crop: HTMLCanvasElement) => Promise<string>

type Kind = 'dot' | 'dash' | 'box' | 'checked' | 'digit'
type Entry = {
  line: ScanLine
  kind: Kind
  box: { x0: number; y0: number; x1: number; y1: number }
  lh: number
  value?: number
  mark: string
  junk?: ScanWord
}

const alnum = (text: string) => text.match(/[\p{L}\p{N}]/gu)?.length ?? 0
const realMarker = /^(?:\(?\d{1,3}[.)]|[•●▪◦‣∙·○■◆▶►➤➢✓✔*»☐☑☒□-]|[–—]|\[[\sxX✓✔]?\])$/u
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : 0
}

function inkIn(gray: Gray, x0: number, y0: number, x1: number, y1: number) {
  const left = Math.max(0, Math.floor(x0))
  const top = Math.max(0, Math.floor(y0))
  const right = Math.min(gray.w, Math.ceil(x1))
  const bottom = Math.min(gray.h, Math.ceil(y1))
  const w = right - left
  const h = bottom - top
  if (w < 6 || h < 6) return null
  const sample: number[] = []
  for (let y = top; y < bottom; y += 2) for (let x = left; x < right; x += 2) sample.push(gray.d[y * gray.w + x])
  sample.sort((a, b) => a - b)
  const background = sample[Math.floor(sample.length * .6)]
  const floor = sample[Math.floor(sample.length * .002)]
  if (background - floor < 40) return { w, h, left, top, blobs: [] as Blob[], background }
  const limit = background - Math.max(28, (background - floor) * .42)
  const seen = new Uint8Array(w * h)
  const blobs: Blob[] = []
  const stack: number[] = []
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const start = y * w + x
      if (seen[start] || gray.d[(top + y) * gray.w + left + x] >= limit) continue
      let x0b = x, x1b = x, y0b = y, y1b = y, area = 0
      seen[start] = 1
      stack.push(start)
      while (stack.length) {
        const at = stack.pop()!
        const px = at % w
        const py = (at - px) / w
        area++
        if (px < x0b) x0b = px
        if (px > x1b) x1b = px
        if (py < y0b) y0b = py
        if (py > y1b) y1b = py
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = px + dx
            const ny = py + dy
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
            const next = ny * w + nx
            if (seen[next] || gray.d[(top + ny) * gray.w + left + nx] >= limit) continue
            seen[next] = 1
            stack.push(next)
          }
        }
      }
      blobs.push({ x0: x0b + left, y0: y0b + top, x1: x1b + left + 1, y1: y1b + top + 1, area })
    }
  }
  return { w, h, left, top, blobs, background }
}
type Blob = { x0: number; y0: number; x1: number; y1: number; area: number }

function crop(gray: Gray, box: { x0: number; y0: number; x1: number; y1: number }, lh: number) {
  const pad = Math.round(lh * .35)
  const scale = Math.max(1, Math.min(4, 70 / Math.max(1, box.y1 - box.y0)))
  const x0 = Math.max(0, Math.floor(box.x0 - pad))
  const y0 = Math.max(0, Math.floor(box.y0 - pad))
  const x1 = Math.min(gray.w, Math.ceil(box.x1 + pad * 1.6))
  const y1 = Math.min(gray.h, Math.ceil(box.y1 + pad))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(8, Math.round((x1 - x0) * scale))
  canvas.height = Math.max(8, Math.round((y1 - y0) * scale))
  const context = canvas.getContext('2d')!
  const image = context.createImageData(canvas.width, canvas.height)
  let lo = 255
  let hi = 0
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const v = gray.d[y * gray.w + x]; if (v < lo) lo = v; if (v > hi) hi = v }
  const span = Math.max(40, hi - lo)
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const sx = Math.min(gray.w - 1, x0 + Math.floor(x / scale))
      const sy = Math.min(gray.h - 1, y0 + Math.floor(y / scale))
      const v = Math.max(0, Math.min(255, ((gray.d[sy * gray.w + sx] - lo) / span) * 255))
      const o = (y * canvas.width + x) * 4
      image.data[o] = image.data[o + 1] = image.data[o + 2] = v < 150 ? 0 : 255
      image.data[o + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
  return canvas
}

function allLines(page: ScanPage) {
  return page.blocks?.flatMap(block => block.paragraphs.flatMap(paragraph => paragraph.lines)) ?? []
}

export async function recoverMarkers(page: ScanPage, gray: Gray, readDigits: DigitReader) {
  const lines = allLines(page).filter(line => alnum(line.text) > 0 && line.words.length)
  const heights = lines.filter(line => alnum(line.text) >= 4).map(line => line.bbox.y1 - line.bbox.y0)
  const lh = median(heights)
  if (lh < 14 || lines.length < 2) return 0
  const anchors: { line: ScanLine; x: number; kind: Kind; value?: number }[] = []
  const entries: Entry[] = []

  for (const line of lines) {
    const first = line.words[0]
    const marker = first.text.trim()
    const isMarker = realMarker.test(marker) || (line.words.length > 1 && /^\(?\d{1,3}[.)]$/u.test(marker))
    if (isMarker && line.words.length > 1) {
      const digit = marker.match(/^\(?(\d{1,3})[.)]$/u)
      anchors.push({ line, x: first.bbox.x0, kind: digit ? 'digit' : /^[-–—]$/u.test(marker) ? 'dash' : /^[☐□]|\[\s?\]/u.test(marker) ? 'box' : 'dot', value: digit ? Number(digit[1]) : undefined })
      continue
    }
    const second = line.words[1]
    // A first "word" that is only noise next to real text is probably a marker the reader mangled.
    const junkFirst = line.words.length > 1 && alnum(first.text) <= 1 && second && second.bbox.x0 - first.bbox.x1 > lh * .3
    const start = junkFirst ? second.bbox.x0 : first.bbox.x0
    const height = line.bbox.y1 - line.bbox.y0
    if (height < lh * .5 || height > lh * 2.2) continue
    if (alnum(line.text) < 2) continue
    const gaps = line.words.slice(1).map((word, i) => word.bbox.x0 - line.words[i].bbox.x1)
    if (gaps.some(gap => gap > lh * 5)) continue
    const region = { x0: start - lh * 5.5, x1: start - lh * .3, y0: line.bbox.y0 - lh * .1, y1: line.bbox.y1 + lh * .1 }
    if (region.x1 - region.x0 < lh) continue
    const taken = lines.some(other => other !== line && other.words.some(word => alnum(word.text) >= 2 && word.confidence >= 50
      && word.bbox.x1 > region.x0 && word.bbox.x0 < region.x1 && word.bbox.y1 > region.y0 + lh * .3 && word.bbox.y0 < region.y1 - lh * .3))
    if (taken) continue
    const found = inkIn(gray, region.x0, region.y0, region.x1, region.y1)
    if (!found || !found.blobs.length) continue
    const blobs = found.blobs.filter(blob => blob.area >= Math.max(3, lh * lh * .002))
    if (!blobs.length || blobs.length > 4) continue
    if (blobs.some(blob => blob.y0 <= found.top && blob.y1 >= found.top + found.h)) continue
    const box = {
      x0: Math.min(...blobs.map(blob => blob.x0)), y0: Math.min(...blobs.map(blob => blob.y0)),
      x1: Math.max(...blobs.map(blob => blob.x1)), y1: Math.max(...blobs.map(blob => blob.y1)),
    }
    const w = box.x1 - box.x0
    const h = box.y1 - box.y0
    if (w > lh * 2.4 || h > lh * 1.25) continue
    if (box.x1 >= region.x1 - 1 || start - box.x1 > lh * 4.5) continue
    const area = blobs.reduce((sum, blob) => sum + blob.area, 0)
    const fill = area / Math.max(1, w * h)
    let kind: Kind | undefined
    if (blobs.length === 1 && h <= lh * .26 && w >= h * 1.5) kind = 'dash'
    else if (blobs.length <= 2 && h <= lh * .6 && w <= lh * .75 && w >= h * .6 && fill > .45) kind = 'dot'
    else if (blobs.length === 1 && h >= lh * .45 && w / h >= .85 && w / h <= 1.25 && fill < .6) kind = 'box'
    else if (h >= lh * .5) kind = 'digit'
    if (!kind) continue
    entries.push({ line, kind, box, lh, mark: '', junk: junkFirst ? first : undefined })
  }
  if (!entries.length) return 0

  // A marker only counts when a second one of the same kind lines up with it.
  const near = (a: number, b: number) => Math.abs(a - b) < lh * 1.1
  const accepted = entries.filter(entry => {
    const others = entries.filter(other => other !== entry && other.kind === entry.kind && near(other.box.x0, entry.box.x0)).length
    const kindOf = (kind: Kind) => kind === 'checked' ? 'box' : kind
    const anchored = anchors.filter(anchor => kindOf(anchor.kind) === kindOf(entry.kind) && near(anchor.x, entry.box.x0)).length
    return others + anchored >= 1
  })
  if (!accepted.length) return 0

  const digits = accepted.filter(entry => entry.kind === 'digit').slice(0, 40)
  for (const entry of digits) {
    try {
      const found = (await readDigits(crop(gray, entry.box, lh))).match(/\d{1,3}/u)
      if (found) entry.value = Number(found[0])
    } catch { /* the sequence below still numbers the list */ }
  }
  // Boxes: a mark inside the square means it was ticked.
  for (const entry of accepted.filter(entry => entry.kind === 'box')) {
    const w = entry.box.x1 - entry.box.x0
    const h = entry.box.y1 - entry.box.y0
    const inner = inkIn(gray, entry.box.x0 + w * .25, entry.box.y0 + h * .25, entry.box.x1 - w * .25, entry.box.y1 - h * .25)
    if (inner && inner.blobs.some(blob => blob.area > w * h * .06)) entry.kind = 'checked'
  }

  // Number each run of digit markers in order, using whatever the reader got right as a guide.
  const runs: Entry[][] = []
  const ordered = [...digits].sort((a, b) => a.line.bbox.y0 - b.line.bbox.y0)
  for (const entry of ordered) {
    const run = runs.at(-1)
    const last = run?.at(-1)
    if (run && last && near(last.box.x0, entry.box.x0) && entry.line.bbox.y0 - last.line.bbox.y1 < lh * 6) run.push(entry)
    else runs.push([entry])
  }
  for (const run of runs) {
    const anchorValues = anchors.filter(anchor => anchor.kind === 'digit' && anchor.value !== undefined && near(anchor.x, run[0].box.x0)
      && anchor.line.bbox.y0 > run[0].line.bbox.y0 - lh * 6 && anchor.line.bbox.y0 < run.at(-1)!.line.bbox.y1 + lh * 6)
    const votes = new Map<number, number>()
    run.forEach((entry, index) => { if (entry.value !== undefined) votes.set(entry.value - index, (votes.get(entry.value - index) ?? 0) + 1) })
    for (const anchor of anchorValues) {
      const index = run.filter(entry => entry.line.bbox.y0 < anchor.line.bbox.y0).length
      votes.set(anchor.value! - index, (votes.get(anchor.value! - index) ?? 0) + 1)
    }
    let offset = 1
    let best = 0
    for (const [candidate, count] of votes) if (candidate >= 0 && count > best) { best = count; offset = candidate }
    run.forEach((entry, index) => { entry.value = offset + index })
  }

  for (const entry of accepted) {
    entry.mark = entry.kind === 'dot' ? '•' : entry.kind === 'dash' ? '-' : entry.kind === 'box' ? '☐' : entry.kind === 'checked' ? '☑' : `${entry.value ?? 1}.`
    const spot = entry.box
    const margin = lh * .25
    const overlaps = (word: ScanWord) => {
      const cx = (word.bbox.x0 + word.bbox.x1) / 2
      const cy = (word.bbox.y0 + word.bbox.y1) / 2
      return cx > spot.x0 - margin && cx < spot.x1 + margin && cy > spot.y0 - margin && cy < spot.y1 + margin && word.bbox.x1 < entry.line.bbox.x0 + lh * 8
    }
    for (const block of page.blocks ?? []) {
      for (const paragraph of block.paragraphs) {
        for (const line of paragraph.lines) {
          if (line === entry.line) continue
          const kept = line.words.filter(word => !overlaps(word))
          if (kept.length === line.words.length) continue
          line.words = kept
          line.text = kept.map(word => word.text).join(' ')
          if (kept.length) { line.bbox = { ...line.bbox, x0: Math.min(...kept.map(word => word.bbox.x0)), x1: Math.max(...kept.map(word => word.bbox.x1)) } }
        }
        paragraph.lines = paragraph.lines.filter(line => line.words.length > 0)
      }
    }
    const line = entry.line
    const real = line.words.filter(word => word !== entry.junk)
    line.words = [{ text: entry.mark, confidence: 96, bbox: { ...spot } } as ScanWord, ...real]
    line.text = line.words.map(word => word.text).join(' ')
    line.bbox = { ...line.bbox, x0: Math.min(line.bbox.x0, spot.x0) }
  }
  return accepted.length
}

export type CellReader = (crop: HTMLCanvasElement, numeric: boolean) => Promise<string>
const numberLike = /^[+−-]?[\d.,]+%?$/u

/** Table cells the reader skipped (often a lone digit) are read again straight from the pixels. */
export async function recoverCells(page: ScanPage, gray: Gray, force: boolean, readCell: CellReader) {
  const lines = allLines(page).filter(line => alnum(line.text) > 0 && line.words.length)
  const lh = median(lines.map(line => line.bbox.y1 - line.bbox.y0).filter(height => height > 0))
  if (lh < 14) return 0
  const table = detectTable(lines, lh, force)
  const host = page.blocks?.[0]?.paragraphs[0]
  if (!table || !host) return 0
  const numericColumn = (col: number) => {
    const cells = table.rows.slice(1).map(row => row[col]).filter(cell => cell.words.length)
    return cells.length > 0 && cells.filter(cell => numberLike.test(cell.text.trim())).length >= cells.length * .6
  }
  let changed = 0
  for (const gap of table.gaps.slice(0, 60)) {
    if (gap.row === 0 && !numericColumn(gap.col)) continue
    const found = inkIn(gray, gap.x0, gap.y0 - lh * .1, gap.x1, gap.y1 + lh * .1)
    const blobs = found?.blobs.filter(blob => blob.area >= Math.max(3, lh * lh * .002)) ?? []
    if (!found || !blobs.length || blobs.length > 12) continue
    if (blobs.some(blob => blob.y0 <= found.top && blob.y1 >= found.top + found.h)) continue
    const box = {
      x0: Math.min(...blobs.map(blob => blob.x0)), y0: Math.min(...blobs.map(blob => blob.y0)),
      x1: Math.max(...blobs.map(blob => blob.x1)), y1: Math.max(...blobs.map(blob => blob.y1)),
    }
    if (box.y1 - box.y0 < lh * .3 || box.y1 - box.y0 > lh * 1.4 || box.x1 - box.x0 > gap.x1 - gap.x0) continue
    const numeric = numericColumn(gap.col)
    let text = ''
    try { text = (await readCell(crop(gray, box, lh), numeric)).replace(/\s+/gu, ' ').trim() } catch { continue }
    if (!alnum(text) || (numeric && !numberLike.test(text))) continue
    host.lines.push({ text, confidence: 90, bbox: { ...box }, words: [{ text, confidence: 90, bbox: { ...box } } as ScanWord] } as ScanLine)
    changed++
  }
  // Digits are the easiest thing to misread (a lost decimal point), so doubtful numbers get a close second look.
  const touched = new Set<ScanLine>()
  for (const row of table.rows.slice(1)) {
    for (const cell of row) {
      if (cell.words.length !== 1) continue
      const word = cell.words[0]
      if (!numberLike.test(word.text) || word.confidence >= 90) continue
      let again = ''
      try { again = (await readCell(crop(gray, word.bbox, lh), true)).replace(/\s+/gu, '').trim() } catch { continue }
      if (!numberLike.test(again) || again === word.text) continue
      word.text = again
      for (const line of allLines(page)) if (line.words.includes(word)) touched.add(line)
      changed++
    }
  }
  for (const line of touched) line.text = line.words.map(word => word.text).join(' ')
  return changed
}
