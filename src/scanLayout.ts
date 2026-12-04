import type { ScanLine as Line, ScanPage as Page } from './scanGeometry'
import type { TextStyle } from './model'
import { readLines } from './ocrCleanup'
import { detectTable } from './detectScanTable'

export type ScanPart = { style: Extract<TextStyle, 'heading' | 'bullet' | 'text' | 'table'>; text: string; checks?: string[] }

const bullet = /^(?:[•●▪◦‣∙·»›]\s*|[-*]\s+)(.+)/u
const listItem = /^(?:\(?\d{1,3}[.)]|\(?[A-Za-z][.)]|\(?[IVXivx]{2,5}[.)])\s+\S/u
const clean = (text: string) => text.replace(/[\t\u00a0 ]+/gu, ' ').trim()
const lineHeight = (line: Line) => line.bbox.y1 - line.bbox.y0

export function plainTextParts(text: string): ScanPart[] {
  const parts: ScanPart[] = []
  for (const value of text.split(/\r?\n/u)) {
    if (value.includes('\t')) {
      const last = parts.at(-1)
      if (last?.style === 'table') last.text += '\n' + value
      else parts.push({ style: 'table', text: value })
      continue
    }
    const line = clean(value)
    if (!/[\p{L}\p{N}]/u.test(line)) continue
    const item = line.match(bullet)
    parts.push(item ? { style: 'bullet', text: item[1] } : { style: 'text', text: line })
  }
  return parts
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

function columnLines(paragraphs: Line[][], typical: number) {
  const rows = paragraphs.flatMap((lines, paragraph) => lines.flatMap(line =>
    splitWideLines(line, typical).map(line => ({ line, paragraph }))))
    .filter(({ line }) => /[\p{L}\p{N}]/u.test(line.text))
    .sort((a, b) => a.line.bbox.y0 - b.line.bbox.y0 || a.line.bbox.x0 - b.line.bbox.x0)
  if (rows.length < 5) return paragraphs
  const leftEdge = rows.reduce((edge, { line }) => Math.min(edge, line.bbox.x0), Infinity)
  const rightEdge = rows.reduce((edge, { line }) => Math.max(edge, line.bbox.x1), 0)
  const width = rightEdge - leftEdge
  const gutter = Math.max(typical * .8, width * .024)
  let best: { center: number; score: number } | undefined
  for (let ratio = .32; ratio <= .68; ratio += .015) {
    const center = leftEdge + ratio * width
    const left = rows.filter(({ line }) => line.bbox.x1 <= center - gutter / 2)
    const right = rows.filter(({ line }) => line.bbox.x0 >= center + gutter / 2)
    if (left.length < 2 || right.length < 2) continue
    const crossings = rows.length - left.length - right.length
    if (crossings > Math.max(2, rows.length * .25)) continue
    const first = Math.max(left[0].line.bbox.y0, right[0].line.bbox.y0)
    const last = Math.min(left[left.length - 1].line.bbox.y1, right[right.length - 1].line.bbox.y1)
    if (last - first < typical * 1.1) continue
    const score = Math.min(left.length, right.length) * 2 - crossings - Math.abs(ratio - .5)
    if (!best || score > best.score) best = { center, score }
  }
  if (!best) return paragraphs

  const groups: Line[][] = []
  let left: typeof rows = []
  let right: typeof rows = []
  function flush() {
    for (const side of [left, right]) {
      let previous: (typeof rows)[number] | undefined
      for (const row of side) {
        if (!previous || previous.paragraph !== row.paragraph || row.line.bbox.y0 - previous.line.bbox.y1 > typical * .9) {
          groups.push([row.line])
        } else {
          groups[groups.length - 1].push(row.line)
        }
        previous = row
      }
    }
    left = []
    right = []
  }

  const firstRight = rows.find(({ line }) => line.bbox.x0 >= best.center + gutter / 2)
  for (const row of rows) {
    const { bbox } = row.line
    if (bbox.x1 <= best.center - gutter / 2 && (!firstRight || bbox.y1 >= firstRight.line.bbox.y0 - typical)) left.push(row)
    else if (bbox.x0 >= best.center + gutter / 2) right.push(row)
    else {
      flush()
      groups.push([row.line])
    }
  }
  flush()
  return groups
}

export function organizePage(page: Page, alternatives: Page[] = [], forceTable = false): ScanPart[] {
  const paragraphs = page.blocks?.flatMap(block => block.paragraphs.map(paragraph => paragraph.lines)) ?? []
  const heights = paragraphs.flat()
    .filter(line => /[\p{L}\p{N}]/u.test(line.text) && lineHeight(line) > 0)
    .map(lineHeight).sort((a, b) => a - b)
  const typical = heights[Math.floor((heights.length - 1) / 2)]
  const parts: ScanPart[] = []
  const readLine = readLines(page, alternatives)
  const table = typical ? detectTable(paragraphs.flat(), typical, forceTable) : undefined
  const groups = table ? paragraphs.map(lines => lines.filter(line => !table.sources.has(line))) :
    typical ? columnLines(paragraphs, typical) : paragraphs
  const tableTop = table?.rows[0][0].bbox.y0 ?? Infinity
  let tablePart: ScanPart | undefined
  if (table) {
    const rows = table.rows.map(row => row.map(readLine))
    tablePart = { style: 'table', text: rows.map(row => row.map(cell => clean(cell.text)).join('\t')).join('\n'),
      checks: rows.flatMap(row => row.flatMap(cell => cell.checks)) }
  }
  for (const paragraph of groups) {
    let current: ScanPart | undefined
    for (const [index, line] of paragraph.entries()) {
      if (tablePart && line.bbox.y0 > tableTop) {
        parts.push(tablePart)
        tablePart = undefined
        current = undefined
      }
      const reading = readLine(line)
      const text = clean(reading.text)
      if (!/[\p{L}\p{N}]/u.test(text)) continue
      const item = text.match(bullet)
      const letters = text.match(/\p{L}/gu)?.join('') ?? ''
      const uppercase = letters.length >= 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()
      const heading = !item && !listItem.test(text) && index === 0 && text.length <= 95 && !/[.!?]$/u.test(text)
        && typical !== undefined && (lineHeight(line) > typical * 1.27 || (uppercase && lineHeight(line) >= typical * 0.94))
      if (item || heading || listItem.test(text) || !current || current.style === 'heading') {
        current = { style: item ? 'bullet' : heading ? 'heading' : 'text', text: item ? item[1] : text, checks: reading.checks }
        parts.push(current)
      } else {
        current.text += ' ' + text
        current.checks?.push(...reading.checks)
      }
    }
  }
  if (tablePart) parts.push(tablePart)
  return groupScanParts(paragraphs.length ? parts : page.confidence >= 55 ? plainTextParts(page.text) : [])
}

export function partsToText(parts: ScanPart[]): string {
  return parts.map(part => (part.style === 'bullet' ? '• ' : '') + part.text).join('\n')
}


export function groupScanParts(parts: ScanPart[]) {
  const grouped: ScanPart[] = []
  let body: ScanPart[] = []
  function flush() {
    if (!body.length) return
    if (body.length === 1) grouped.push(body[0])
    else grouped.push({ style: 'text', text: partsToText(body), checks: body.flatMap(part => part.checks ?? []) })
    body = []
  }
  for (const part of parts) {
    if (part.style === 'heading' || part.style === 'table') {
      flush()
      grouped.push(part)
    } else body.push(part)
  }
  flush()
  return grouped
}
