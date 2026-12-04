import type { ScanLine as Line } from './scanGeometry'

const center = (line: Line) => (line.bbox.y0 + line.bbox.y1) / 2

function fragments(line: Line, height: number) {
  const result: Line[] = []
  let start = 0
  const words = line.words
  for (let end = 1; end <= words.length; end++) {
    if (end < words.length && words[end].bbox.x0 - words[end - 1].bbox.x1 < height * 1.7) continue
    const group = words.slice(start, end)
    result.push({ ...line, words: group, text: group.map(word => word.text).join(' '),
      bbox: { ...line.bbox, x0: group[0].bbox.x0, x1: group[group.length - 1].bbox.x1 } })
    start = end
  }
  return result.length ? result : [line]
}

export function detectTable(lines: Line[], height: number, force: boolean) {
  const source = new Map<Line, Line>()
  const fragmentsByRow: Line[][] = []
  const cells = lines.flatMap(line => fragments(line, height).map(cell => {
    source.set(cell, line)
    return cell
  })).filter(cell => /[\p{L}\p{N}]/u.test(cell.text) && (force || cell.confidence >= 45))
    .sort((a, b) => center(a) - center(b))
  for (const cell of cells) {
    const last = fragmentsByRow.at(-1)
    if (last && Math.abs(center(cell) - center(last[0])) <= height * .46) last.push(cell)
    else fragmentsByRow.push([cell])
  }
  const rows = fragmentsByRow.map(row => row.sort((a, b) => a.bbox.x0 - b.bbox.x0))
  let best: { rows: Line[][]; count: number } | undefined
  for (const [index, row] of rows.entries()) {
    if (row.length < 2 || row.length > 10) continue
    const columns = [row]
    for (let i = index + 1; i < rows.length; i++) {
      const next = rows[i]
      const previous = columns.at(-1)!
      if (center(next[0]) - center(previous[0]) > height * 5.5 || next.length !== row.length
        || next.some((cell, col) => Math.abs(cell.bbox.x0 - row[col].bbox.x0) > height * .85)) break
      columns.push(next)
    }
    const numericRows = columns.slice(1).filter(cells => cells.slice(1).some(cell => /^[+−-]?[\d.,]+(?:\s|%|$)/u.test(cell.text))).length
    if (columns.length < (force ? 2 : 3) || (!force && row.length === 2 && numericRows < 2)) continue
    const count = columns.length * row.length
    if (!best || count > best.count) best = { rows: columns, count }
  }
  if (!best) return undefined
  return { rows: best.rows, sources: new Set(best.rows.flat().map(cell => source.get(cell)!)) }
}
