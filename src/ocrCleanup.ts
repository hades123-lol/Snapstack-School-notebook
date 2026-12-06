import type { ScanLine as Line, ScanPage as Page, ScanWord as Word } from './scanGeometry'
import { ocrDistance, repairWord } from './spell'
import { tidyLine } from './tidy'

type Speller = Parameters<typeof repairWord>[0]

const token = (text: string) => text.match(/^([^\p{L}\p{N}]*)(\p{L}[\p{L}\p{M}\d'’-]*)([^\p{L}\p{N}]*)$/u)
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
  return x >= .6 * Math.max(a.bbox.x1 - a.bbox.x0, b.bbox.x1 - b.bbox.x0)
    && y >= .55 * Math.max(a.bbox.y1 - a.bbox.y0, b.bbox.y1 - b.bbox.y0)
}

export function readLines(page: Page, alternatives: Page[], speller?: Speller) {
  const candidates = alternatives.filter(other => Math.abs((other.rotateRadians ?? 0) - (page.rotateRadians ?? 0)) < .004)
    .flatMap(pageWords).filter(word => word.confidence >= 70 && isWord.test(word.text))
  const rows = new Map<number, Word[]>()
  for (const candidate of candidates) {
    const row = Math.floor((candidate.bbox.y0 + candidate.bbox.y1) / 80)
    const words = rows.get(row)
    if (words) words.push(candidate)
    else rows.set(row, [candidate])
  }

  return (line: Line) => {
    if (!line.words.length) return { text: tidyLine(line.text), checks: [] as string[] }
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
      const uncertain = match && word.confidence < 76
      const nearby = numeric || uncertain
        ? [row - 1, row, row + 1].flatMap(index => rows.get(index) ?? []).filter(other => samePosition(word, other)) : []
      const guesses = match && uncertain ? nearby.filter(other => {
        const alternative = token(other.text)
        if (!alternative || /\d/u.test(other.text) || other.confidence < Math.max(80, word.confidence + 10)) return false
        if (resembles(match[2], alternative[2])) return true
        return Boolean(speller) && !speller!.correct(match[2]) && speller!.correct(alternative[2])
          && ocrDistance(match[2], alternative[2]) <= 1.6
      }) : []
      const disputedValue = numeric && nearby.some(other => /\d/u.test(other.text) && normalize(other.text) !== normalize(word.text))
      const distinct = new Set(guesses.map(other => normalize(token(other.text)![2])))
      const alternative = distinct.size === 1 ? token(guesses[0].text) : null
      let value = match && alternative ? match[1] + alternative[2] + match[3] : word.text
      if (match && speller && value === word.text) {
        const repaired = repairWord(speller, match[2], word.confidence)
        if (repaired) value = match[1] + repaired + match[3]
      }
      if (disputedValue || value !== word.text || (word.confidence < 68 && isWord.test(word.text))) checks.push(value)
      text += value
    }
    return { text: tidyLine(text + line.text.slice(cursor)), checks }
  }
}
