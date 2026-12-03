import type { Line, Page } from 'tesseract.js'
import type { TextStyle } from './model'

export type ScanPart = { style: Extract<TextStyle, 'heading' | 'bullet' | 'text'>; text: string }

const bullet = /^(?:[•●▪◦‣∙·»›]\s*|[-*]\s+)(.+)/u
const numbered = /^\d{1,3}[.)]\s+\S/u
const clean = (text: string) => text.replace(/[\t\u00a0 ]+/gu, ' ').trim()
const lineHeight = (line: Line) => line.bbox.y1 - line.bbox.y0

export function plainTextParts(text: string): ScanPart[] {
  return text.split(/\n+/u).flatMap<ScanPart>(value => {
    const line = clean(value)
    if (!/[\p{L}\p{N}]/u.test(line)) return []
    const item = line.match(bullet)
    return [item ? { style: 'bullet', text: item[1] } : { style: 'text', text: line }]
  })
}

export function organizePage(page: Page): ScanPart[] {
  const paragraphs = page.blocks?.flatMap(block => block.paragraphs) ?? []
  const heights = paragraphs.flatMap(paragraph => paragraph.lines)
    .filter(line => clean(line.text).length > 8 && lineHeight(line) > 0)
    .map(lineHeight).sort((a, b) => a - b)
  const typical = heights[Math.floor((heights.length - 1) / 2)]
  const parts: ScanPart[] = []
  for (const paragraph of paragraphs) {
    let current: ScanPart | undefined
    for (const [index, line] of paragraph.lines.entries()) {
      const text = clean(line.text)
      if (!/[\p{L}\p{N}]/u.test(text)) continue
      const item = text.match(bullet)
      const letters = text.match(/\p{L}/gu)?.join('') ?? ''
      const uppercase = letters.length >= 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()
      const heading = index === 0 && text.length <= 95 && !/[.!?]$/u.test(text)
        && typical !== undefined && (lineHeight(line) > typical * 1.27 || (uppercase && lineHeight(line) >= typical * 0.94))
      if (item || heading || numbered.test(text) || !current || current.style === 'heading') {
        current = { style: item ? 'bullet' : heading ? 'heading' : 'text', text: item ? item[1] : text }
        parts.push(current)
      } else {
        current.text += ' ' + text
      }
    }
  }
  return parts.length ? parts : plainTextParts(page.text)
}

export function partsToText(parts: ScanPart[]): string {
  return parts.map(part => (part.style === 'bullet' ? '• ' : '') + part.text).join('\n')
}

