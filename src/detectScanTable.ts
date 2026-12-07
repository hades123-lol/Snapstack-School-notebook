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
  const reach = height * .85
  const sits = (cell: Line, head: Line) => Math.abs(cell.bbox.x0 - head.bbox.x0) <= reach
    || Math.abs(cell.bbox.x1 - head.bbox.x1) <= reach
    || Math.abs((cell.bbox.x0 + cell.bbox.x1) / 2 - (head.bbox.x0 + head.bbox.x1) / 2) <= reach
  for (const [index, row] of rows.entries()) {
    if (row.length < 2 || row.length > 10) continue
    const columns: Line[][] = [row]
    for (let i = index + 1; i < rows.length; i++) {
      const next = rows[i]
      const previous = columns.at(-1)!
      if (center(next[0]) - center(previous.find(cell => cell.words.length) ?? previous[0]) > height * 5.5) break
      // Cells the reader skipped leave gaps: a row still belongs when what it has lines up with the columns.
      const placed: (Line | undefined)[] = row.map(() => undefined)
      let fits = true
      for (const cell of next) {
        const col = row.findIndex((head, c) => !placed[c] && (Math.abs(cell.bbox.x0 - head.bbox.x0) <= reach) )
          >= 0 ? row.findIndex((head, c) => !placed[c] && Math.abs(cell.bbox.x0 - head.bbox.x0) <= reach)
          : row.findIndex((head, c) => !placed[c] && sits(cell, head))
        if (col < 0) { fits = false; break }
        placed[col] = cell
      }
      const have = placed.filter(Boolean).length
      if (!fits || have < Math.max(2, Math.ceil(row.length * .6))) break
      const y0 = Math.min(...next.map(cell => cell.bbox.y0))
      const y1 = Math.max(...next.map(cell => cell.bbox.y1))
      columns.push(placed.map((cell, c) => cell ?? { text: '', confidence: 100, words: [], bbox: { x0: row[c].bbox.x0, x1: row[c].bbox.x1, y0, y1 } }))
    }
    const numericRows = columns.slice(1).filter(cells => cells.slice(1).some(cell => /^[+−-]?[\d.,]+(?:\s|%|$)/u.test(cell.text))).length
    if (columns.length < (force ? 2 : 3) || (!force && row.length === 2 && numericRows < 2)) continue
    const count = columns.length * row.length
    if (!best || count > best.count) best = { rows: columns, count }
  }
  if (!best) return undefined
  const gaps: Gap[] = []
  const grid = best.rows
  for (const [r, row] of grid.entries()) {
    for (const [c, cell] of row.entries()) {
      if (cell.words.length) continue
      const column = grid.map(cells => cells[c]).filter(entry => entry.words.length)
      const nextLeft = Math.min(...grid.flatMap(cells => cells[c + 1]?.words.length ? [cells[c + 1].bbox.x0] : []), Infinity)
      const prevRight = Math.max(...grid.flatMap(cells => cells[c - 1]?.words.length ? [cells[c - 1].bbox.x1] : []), -Infinity)
      gaps.push({
        row: r, col: c,
        x0: Math.max(Math.min(...column.map(entry => entry.bbox.x0)) - height * .4, prevRight + height * .25),
        x1: Math.min(Math.max(...column.map(entry => entry.bbox.x1)) + height * .4, nextLeft - height * .25),
        y0: cell.bbox.y0, y1: cell.bbox.y1,
      })
    }
  }
  return { rows: grid, gaps, sources: new Set(grid.flat().map(cell => source.get(cell)).filter((line): line is Line => Boolean(line))) }
}

export type Gap = { row: number; col: number; x0: number; x1: number; y0: number; y1: number }
