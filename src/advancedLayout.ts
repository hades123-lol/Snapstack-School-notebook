import type { ScanPart } from './scanLayout'

type Span = { offset: number; length: number }
type TextRegion = { content: string; spans?: Span[] }
type Layout = {
  content?: string
  paragraphs?: (TextRegion & { role?: string })[]
  pages?: { words?: (TextRegion & { confidence: number })[]; lines?: TextRegion[] }[]
  tables?: {
    rowCount: number
    columnCount: number
    spans?: Span[]
    cells: (TextRegion & { rowIndex: number; columnIndex: number })[]
  }[]
}

const listMarker = /^\s*(?:[•●▪◦‣∙·*–-]|\(?\d+[.)]|\(?[a-z][.)]|\(?[ivx]{2,5}[.)])\s+/iu
const overlaps = (a: Span, b: Span) => a.offset < b.offset + b.length && b.offset < a.offset + a.length
const startsAt = (region: { spans?: Span[] }) => region.spans?.[0]?.offset ?? Infinity

export function advancedLayout(result: Layout): ScanPart[] {
  const words = (result.pages ?? []).flatMap(page => page.words ?? [])
    .filter(word => word.confidence < .75 && word.content.trim())
  const lines = (result.pages ?? []).flatMap(page => page.lines ?? [])
  const hasOverlap = (a: { spans?: Span[] }, b: { spans?: Span[] }) =>
    a.spans?.some(span => b.spans?.some(other => overlaps(span, other))) ?? false
  const checks = (region: { spans?: Span[] }) => words.filter(word => hasOverlap(region, word)).map(word => word.content)
  const parts: { position: number; part: ScanPart }[] = []
  const headingRoles = new Set(['title', 'sectionHeading'])
  const decorative = new Set(['pageHeader', 'pageFooter', 'pageNumber'])
  const tables = (result.tables ?? []).filter(table =>
    Number.isInteger(table.rowCount) && Number.isInteger(table.columnCount) &&
    table.rowCount > 0 && table.columnCount > 0 && table.rowCount * table.columnCount <= 3000)
  for (const table of tables) {
    const rows = Array.from({ length: table.rowCount }, () => Array<string>(table.columnCount).fill(''))
    for (const cell of table.cells) {
      if (rows[cell.rowIndex]?.[cell.columnIndex] === undefined) continue
      rows[cell.rowIndex][cell.columnIndex] = cell.content.replace(/\s+/gu, ' ').trim()
    }
    parts.push({ position: startsAt(table), part: {
      style: 'table', text: rows.map(row => row.join('\t')).join('\n'), checks: checks(table),
    } })
  }

  const paragraphs = result.paragraphs?.length ? result.paragraphs : lines
  for (const paragraph of paragraphs) {
    const role = 'role' in paragraph ? String(paragraph.role) : ''
    if (decorative.has(role)) continue
    const mapped = lines.filter(line => hasOverlap(paragraph, line))
    const visible = mapped.filter(line => !tables.some(table => hasOverlap(table, line)))
    if (mapped.length && !visible.length) continue
    if (!mapped.length && tables.some(table => hasOverlap(table, paragraph))) continue
    const structured = visible.some(line => listMarker.test(line.content)) || visible.length < mapped.length
    const text = (structured ? visible.map(line => line.content).join('\n') : paragraph.content).trim()
    if (text) parts.push({ position: visible.length < mapped.length ? startsAt(visible[0]) : startsAt(paragraph), part: {
      style: headingRoles.has(role) ? 'heading' : 'text', text, checks: checks(paragraph),
    } })
  }

  return parts.length ? parts.sort((a, b) => a.position - b.position).map(item => item.part) :
    result.content?.trim() ? [{ style: 'text', text: result.content.trim() }] : []
}
