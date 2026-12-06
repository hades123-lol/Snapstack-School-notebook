import type { ScanLine as Line, ScanPage as Page } from './scanGeometry'
import type { TextStyle } from './model'
import { readLines } from './ocrCleanup'
import { detectTable } from './detectScanTable'
import { tidyLine } from './tidy'

export type ScanPart = {
  style: Extract<TextStyle, 'heading' | 'subheading' | 'bullet' | 'numbered' | 'check' | 'text' | 'table'>
  text: string
  checks?: string[]
  checked?: boolean
  num?: number
}

type Speller = Parameters<typeof readLines>[2]
type Kind = 'bullet' | 'numbered' | 'check' | 'plain'
type Item = { line: Line; text: string; checks: string[]; kind: Kind; body: string; num?: number; checked?: boolean; textX: number }

const bulletGlyph = /^(?:[•●▪◦‣∙·»›○■◆◇▶►➤➢✓✔*]\s*|[-–—]\s+)(?=\S)/u
const checkbox = /^(?:(\[\s?\]|☐|□|\(\s\))|(\[[xX✓✔]\]|☑|☒|✔))\s*(?=\S)/u
const numbered = /^\(?(\d{1,3})[.)]\s+(?=\S)/u
const sentenceEnd = /[.!?…:]["')\]”’]?$/u
const clean = (text: string) => text.replace(/[\t  ]+/gu, ' ').trim()
const lineHeight = (line: Line) => line.bbox.y1 - line.bbox.y0
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : 0
}
const hasText = (text: string) => /[\p{L}\p{N}]/u.test(text)

let lexicon: ((word: string) => boolean) | undefined
export function setLexicon(check?: (word: string) => boolean) { lexicon = check }

export function plainTextParts(text: string): ScanPart[] {
  const parts: ScanPart[] = []
  let paragraph: string[] = []
  const flush = () => {
    if (paragraph.length) parts.push({ style: 'text', text: joinLines(paragraph) })
    paragraph = []
  }
  for (const value of text.split(/\r?\n/u)) {
    if (value.includes('\t')) {
      flush()
      const last = parts.at(-1)
      if (last?.style === 'table') last.text += '\n' + value
      else parts.push({ style: 'table', text: value })
      continue
    }
    const line = clean(value)
    if (!hasText(line)) { flush(); continue }
    const box = line.match(checkbox)
    const item = line.match(bulletGlyph)
    const count = line.match(numbered)
    if (box) { flush(); parts.push({ style: 'check', text: line.slice(box[0].length), checked: Boolean(box[2]) }) }
    else if (item) { flush(); parts.push({ style: 'bullet', text: line.slice(item[0].length) }) }
    else if (count) { flush(); parts.push({ style: 'numbered', text: line.slice(count[0].length), num: Number(count[1]) }) }
    else paragraph.push(line)
  }
  flush()
  return parts
}

function joinLines(lines: string[]) {
  let result = ''
  for (const line of lines) {
    if (!result) { result = line; continue }
    const hyphen = result.match(/(\p{L}{2,})-$/u)
    const first = line.match(/^(\p{L}+)/u)?.[1]
    if (hyphen && first && /^\p{Ll}/u.test(first)) {
      const compound = /^(?:self|well|non|ex|co|anti|semi|multi|long|short|high|low|full|part|real)$/iu.test(hyphen[1])
      const joinable = lexicon ? lexicon((hyphen[1] + first).toLowerCase()) : true
      result = joinable && !compound ? result.slice(0, -1) + line : result + line
      continue
    }
    result += ' ' + line
  }
  return result
}

function splitWideLines(line: Line, typical: number) {
  const words = line.words
  const groups: (typeof words)[] = []
  let start = 0
  for (let i = 1; i < words.length; i++) {
    if (words[i].bbox.x0 - words[i - 1].bbox.x1 < typical * 2.2) continue
    groups.push(words.slice(start, i))
    start = i
  }
  if (!groups.length) return [line]
  groups.push(words.slice(start))
  return groups.map(group => ({
    ...line,
    words: group,
    text: group.map(word => word.text).join(' '),
    bbox: { ...line.bbox, x0: group[0].bbox.x0, x1: group[group.length - 1].bbox.x1 },
  }))
}

/** Reading order as runs of lines: a single column, or full-width lines and then each column. */
function orderLines(lines: Line[], typical: number): Line[][] {
  const flat = lines.filter(line => hasText(line.text)).sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0)
  if (flat.length < 6) return [flat]
  const rows = flat.flatMap(line => splitWideLines(line, typical).map(piece => ({ line: piece, whole: line })))
  const leftEdge = rows.reduce((edge, { line }) => Math.min(edge, line.bbox.x0), Infinity)
  const rightEdge = rows.reduce((edge, { line }) => Math.max(edge, line.bbox.x1), 0)
  const width = rightEdge - leftEdge
  const gutter = Math.max(typical * .8, width * .024)
  let best: { center: number; score: number } | undefined
  for (let ratio = .32; ratio <= .68; ratio += .015) {
    const center = leftEdge + ratio * width
    const left = rows.filter(({ line }) => line.bbox.x1 <= center - gutter / 2)
    const right = rows.filter(({ line }) => line.bbox.x0 >= center + gutter / 2)
    if (left.length < 3 || right.length < 3) continue
    const crossings = rows.length - left.length - right.length
    if (crossings > Math.max(2, rows.length * .25)) continue
    const first = Math.max(left[0].line.bbox.y0, right[0].line.bbox.y0)
    const last = Math.min(left[left.length - 1].line.bbox.y1, right[right.length - 1].line.bbox.y1)
    if (last - first < typical * 2.2) continue
    const score = Math.min(left.length, right.length) * 2 - crossings - Math.abs(ratio - .5)
    if (!best || score > best.score) best = { center, score }
  }
  if (!best) return [flat]
  const runs: Line[][] = []
  let left: Line[] = []
  let right: Line[] = []
  const flush = () => {
    if (left.length) runs.push(left)
    if (right.length) runs.push(right)
    left = []
    right = []
  }
  const firstRight = rows.find(({ line }) => line.bbox.x0 >= best.center + gutter / 2)
  for (const { line, whole } of rows) {
    const { bbox } = line
    if (bbox.x1 <= best.center - gutter / 2 && (!firstRight || bbox.y1 >= firstRight.line.bbox.y0 - typical)) left.push(line)
    else if (bbox.x0 >= best.center + gutter / 2) right.push(line)
    else { flush(); runs.push([whole]) }
  }
  flush()
  return runs
}

export function organizePage(page: Page, alternatives: Page[] = [], forceTable = false, speller?: Speller): ScanPart[] {
  const paragraphs = page.blocks?.flatMap(block => block.paragraphs.map(paragraph => paragraph.lines)) ?? []
  const allLines = paragraphs.flat().filter(line => hasText(line.text) && lineHeight(line) > 0)
  const typical = median(allLines.map(lineHeight))
  if (!paragraphs.length || !typical) return page.confidence >= 55 ? plainTextParts(page.text) : []
  const readLine = readLines(page, alternatives, speller)
  const table = detectTable(paragraphs.flat(), typical, forceTable)
  const usable = table ? paragraphs.flat().filter(line => !table.sources.has(line)) : paragraphs.flat()
  const runs = orderLines(usable, typical)
  const tableTop = table?.rows[0][0].bbox.y0 ?? Infinity
  let tablePart: ScanPart | undefined
  if (table) {
    const rows = table.rows.map(row => row.map(readLine))
    tablePart = { style: 'table', text: rows.map(row => row.map(cell => clean(cell.text)).join('\t')).join('\n'),
      checks: rows.flatMap(row => row.flatMap(cell => cell.checks)) }
  }

  const parts: ScanPart[] = []
  for (const run of runs) {
    const items: Item[] = []
    for (const line of run) {
      const reading = readLine(line)
      const text = clean(reading.text)
      if (!hasText(text)) continue
      items.push({ line, text, checks: reading.checks, kind: 'plain', body: text, textX: line.bbox.x0 })
    }
    if (!items.length) continue
    markLists(items, typical)
    const widths = items.filter(item => item.body.length >= 12).map(item => (item.line.bbox.x1 - item.line.bbox.x0) / item.text.length)
    const typicalWidth = widths.length ? median(widths) : 0
    const gaps = items.slice(1).map((item, i) => item.line.bbox.y0 - items[i].line.bbox.y1).filter(gap => gap > -typical * .3)
    const normalGap = Math.max(typical * .12, median(gaps.filter(gap => gap < typical * 1.6)))
    const left = Math.min(...items.map(item => item.line.bbox.x0))
    const right = Math.max(...items.map(item => item.line.bbox.x1))
    const span = Math.max(1, right - left)
    let current: { part: ScanPart; lines: string[]; last: Item; start: Item } | undefined
    const close = () => {
      if (!current) return
      current.part.text = tidyLine(joinLines(current.lines))
      if (current.part.text) parts.push(current.part)
      current = undefined
    }
    for (const [index, item] of items.entries()) {
      if (tablePart && item.line.bbox.y0 > tableTop) { close(); parts.push(tablePart); tablePart = undefined }
      const height = lineHeight(item.line)
      const letters = item.body.match(/\p{L}/gu)?.join('') ?? ''
      const upper = letters.length >= 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()
      const previous = items[index - 1]
      const next = items[index + 1]
      const gapBefore = previous ? item.line.bbox.y0 - previous.line.bbox.y1 : Infinity
      const gapAfter = next ? next.line.bbox.y0 - item.line.bbox.y1 : Infinity
      const centered = Math.abs((item.line.bbox.x0 + item.line.bbox.x1) / 2 - (left + right) / 2) < span * .08
        && item.line.bbox.x1 - item.line.bbox.x0 < span * .8
      const short = item.body.length <= 90 && !/[.!?,;]$/u.test(item.body)
      const charWidth = (item.line.bbox.x1 - item.line.bbox.x0) / Math.max(1, item.text.length)
      const wide = typicalWidth > 0 && item.body.length >= 3 && charWidth > typicalWidth * 1.22 && height >= typical * .85
      const big = height > typical * 1.28 || wide
      const isHeading = item.kind === 'plain' && short && (big || (upper && height >= typical * .94 && item.body.length <= 60)
        || (index === 0 && centered && gapAfter > normalGap * 1.4 && item.body.length <= 70))
      const isSub = item.kind === 'plain' && !isHeading && short && item.body.length <= 64 && !!next
        && ((/:$/u.test(item.body) && !/\s{2}/u.test(item.body)) || (gapBefore > normalGap * 1.7 && gapAfter < gapBefore * .8 && height >= typical * 1.08 && /^\p{Lu}/u.test(item.body)))
      if (isHeading || isSub) {
        close()
        current = { part: { style: isHeading ? 'heading' : 'subheading', text: '', checks: [...item.checks] }, lines: [item.body], last: item, start: item }
        close()
        continue
      }
      if (item.kind !== 'plain') {
        close()
        const style = item.kind
        current = { part: { style, text: '', checks: [...item.checks], num: item.num, checked: item.checked }, lines: [item.body], last: item, start: item }
        continue
      }
      if (current) {
        const inList = current.part.style !== 'text'
        const fill = Math.max(1, current.last.line.bbox.x1 - left) / span
        const startsNewBlock = gapBefore > Math.max(normalGap * 1.75, typical * .72)
          || (!inList && item.line.bbox.x0 - current.last.line.bbox.x0 > typical * 1.5 && sentenceEnd.test(current.last.text))
          || (!inList && fill < .62 && sentenceEnd.test(current.last.text) && item.line.bbox.x0 <= current.last.line.bbox.x0 + typical)
          || (inList && item.line.bbox.x0 < current.start.textX - typical * .9)
        if (!startsNewBlock) {
          current.lines.push(item.body)
          current.part.checks?.push(...item.checks)
          current.last = item
          continue
        }
        close()
      }
      current = { part: { style: 'text', text: '', checks: [...item.checks] }, lines: [item.body], last: item, start: item }
    }
    close()
  }
  if (tablePart) parts.push(tablePart)
  return finishParts(parts)
}

/** Decide which lines start a bullet, a number, or a checkbox, including bullets the reader saw as letters. */
function markLists(items: Item[], typical: number) {
  const marker = /^[eo*«»°©¢®•●▪◦‣∙·○■◆▶►➤➢+~—–-]$/u
  const starts = new Map<string, Item[]>()
  for (const item of items) {
    const first = item.line.words[0]
    const second = item.line.words[1]
    if (!first || !second) continue
    const text = first.text.trim()
    if (!marker.test(text)) continue
    if (first.bbox.x1 - first.bbox.x0 > lineHeight(item.line) * 1.0) continue
    if (second.bbox.x0 - first.bbox.x1 < typical * .18) continue
    const key = text
    starts.set(key, [...(starts.get(key) ?? []), item])
  }
  const confirmed = new Set<Item>()
  for (const [glyph, group] of starts) {
    const strong = !/^[eo]$/u.test(glyph)
    const aligned = group.filter(item => Math.abs(item.line.bbox.x0 - median(group.map(entry => entry.line.bbox.x0))) < typical * .8)
    if ((strong && aligned.length >= 1) || aligned.length >= 2) aligned.forEach(item => confirmed.add(item))
  }
  for (const item of items) {
    const box = item.text.match(checkbox)
    const glyph = item.text.match(bulletGlyph)
    const count = item.text.match(numbered)
    if (box) { item.kind = 'check'; item.body = item.text.slice(box[0].length); item.checked = Boolean(box[2]) }
    else if (glyph) { item.kind = 'bullet'; item.body = item.text.slice(glyph[0].length) }
    else if (confirmed.has(item)) { item.kind = 'bullet'; item.body = item.text.replace(/^\S+\s+/u, '') }
    else if (count) { item.kind = 'numbered'; item.body = item.text.slice(count[0].length); item.num = Number(count[1]) }
    if (item.kind !== 'plain') {
      const second = item.line.words[1]
      item.textX = second ? second.bbox.x0 : item.line.bbox.x0
    }
    if (!item.body.trim()) item.kind = 'plain'
  }
}

function finishParts(parts: ScanPart[]) {
  const result: ScanPart[] = []
  for (const part of parts) {
    const text = part.style === 'table' ? part.text : part.text.trim()
    if (!hasText(text)) continue
    if (part.style === 'numbered' && result.at(-1)?.style === 'numbered') part.num = undefined
    result.push({ ...part, text })
  }
  return result
}

export function partsToText(parts: ScanPart[]): string {
  let count = 0
  return parts.map(part => {
    count = part.style === 'numbered' ? (part.num ?? count + 1) : 0
    const prefix = part.style === 'bullet' ? '• ' : part.style === 'numbered' ? count + '. '
      : part.style === 'check' ? (part.checked ? '[x] ' : '[ ] ') : ''
    return prefix + part.text
  }).join('\n')
}

/** Drop empty parts and keep the rest as separate blocks. */
export function groupScanParts(parts: ScanPart[]) {
  return parts.filter(part => hasText(part.text))
}
