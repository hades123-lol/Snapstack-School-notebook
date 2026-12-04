import type { ScanLine as Line, ScanPage as Page, ScanWord as Word } from './scanGeometry'

const token = (text: string) => text.match(/^([^\p{L}\p{N}]*)(\p{L}[\p{L}\p{M}\d]*)([^\p{L}\p{N}]*)$/u)
const normalize = (text: string) => text.normalize('NFC').toLowerCase()
const isWord = /\p{L}|\p{N}/u

export function pageWords(page: Page) {
  return page.blocks?.flatMap(block => block.paragraphs.flatMap(paragraph => paragraph.lines.flatMap(line => line.words))) ?? []
}

function resembles(original: string, candidate: string) {
  const a = normalize(original)
  const b = normalize(candidate)
  if (a === b || Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false
  const [shorter, longer] = a.length < b.length ? [a, b] : [b, a]
  const first = [...shorter].findIndex((letter, index) => letter !== longer[index])
  if (first === -1) return true
  if (shorter.length === longer.length) return shorter.slice(first + 1) === longer.slice(first + 1)
  return shorter.slice(first) === longer.slice(first + 1)
}

function samePosition(a: Word, b: Word) {
  const x = Math.min(a.bbox.x1, b.bbox.x1) - Math.max(a.bbox.x0, b.bbox.x0)
  const y = Math.min(a.bbox.y1, b.bbox.y1) - Math.max(a.bbox.y0, b.bbox.y0)
  return x >= .7 * Math.max(a.bbox.x1 - a.bbox.x0, b.bbox.x1 - b.bbox.x0)
    && y >= .6 * Math.max(a.bbox.y1 - a.bbox.y0, b.bbox.y1 - b.bbox.y0)
}

export function readLines(page: Page, alternatives: Page[]) {
  const candidates = alternatives.filter(other => Math.abs((other.rotateRadians ?? 0) - (page.rotateRadians ?? 0)) < .004)
    .flatMap(pageWords).filter(word => word.confidence >= 75 && isWord.test(word.text))
  const rows = new Map<number, Word[]>()
  for (const candidate of candidates) {
    const row = Math.floor((candidate.bbox.y0 + candidate.bbox.y1) / 80)
    const words = rows.get(row)
    if (words) words.push(candidate)
    else rows.set(row, [candidate])
  }

  return (line: Line) => {
    if (!line.words.length) return { text: line.text, checks: [] as string[] }
    const readable = line.words.filter(word => isWord.test(word.text))
    // Layout artifacts often contain punctuation and only one or two very weak characters.
    if (line.confidence < 40 && readable.every(word => word.confidence < 48)) return { text: '', checks: [] }

    const checks: string[] = []
    let cursor = 0
    let text = ''
    for (const word of line.words) {
      const start = line.text.indexOf(word.text, cursor)
      if (start < 0) continue
      text += line.text.slice(cursor, start)
      cursor = start + word.text.length

      const match = token(word.text)
      const row = Math.floor((word.bbox.y0 + word.bbox.y1) / 80)
      const numeric = /\d/u.test(word.text)
      const nearby = numeric || (match && word.confidence < 68)
        ? [row - 1, row, row + 1].flatMap(index => rows.get(index) ?? []).filter(other => samePosition(word, other)) : []
      const guesses = match && word.confidence < 68 ? nearby.filter(other => {
        const alternative = token(other.text)
        return other.confidence >= 85 && !/\d/u.test(other.text) && alternative && resembles(match[2], alternative[2])
      }) : []
      const disputedValue = numeric && nearby.some(other => /\d/u.test(other.text) && normalize(other.text) !== normalize(word.text))
      const distinct = new Set(guesses.map(other => normalize(token(other.text)![2])))
      const alternative = distinct.size === 1 ? token(guesses[0].text) : null
      const value = match && alternative ? match[1] + alternative[2] + match[3] : word.text
      if (disputedValue || value !== word.text || (word.confidence < 68 && isWord.test(word.text))) checks.push(value)
      text += value
    }
    return { text: text + line.text.slice(cursor), checks }
  }
}
