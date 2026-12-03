import type { Block } from './model'

const stopWords = new Set((
  'a an and are as at be been but by can could do does for from had has have he her how i if in is it its me my ' +
  'of on or our she so than that the their them then there these they this those to up was we were what when ' +
  'where which who why will with would you your at ang ay ayan ba dahil din dito doon galing ito iyan ka ' +
  'kami kayo kaya kung lang may mga mo na naman nang ng niya nila pa para pero po rin sa siya tayo wala yung'
).split(' '))

type Candidate = {
  text: string
  terms: Set<string>
  section: number
  order: number
  weight: number
}

const sentenceSegmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'sentence' })
  : undefined

function sentenceLines(text: string) {
  return text.split(/\r?\n+/u).flatMap(line => {
    const clean = line.trim().replace(/^(?:[•▪●]\s*|[-*]\s+|\d+[.)]\s+)/u, '').replace(/\s+/gu, ' ')
    if (!clean) return []
    return sentenceSegmenter
      ? Array.from(sentenceSegmenter.segment(clean), part => part.segment.trim())
      : clean.split(/(?<=[.!?])\s+/u)
  })
}

function termsOf(text: string) {
  const words = text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  const meaningful = words.filter(word => word.length >= 2 && !stopWords.has(word))
  return { terms: new Set(meaningful.length ? meaningful : words), signature: words.join(' ') }
}

function overlap(a: Set<string>, b: Set<string>) {
  const shared = [...a].filter(word => b.has(word)).length
  return shared / (a.size + b.size - shared)
}

function compact(text: string) {
  const words = text.split(' ')
  return words.length > 39 ? words.slice(0, 36).join(' ').replace(/[,;:]$/u, '') + '…' : text
}

export function summarizeBlocks(blocks: Block[]) {
  const candidates: Candidate[] = []
  const headings: Candidate[] = []
  const seen = new Set<string>()
  let section = 0
  let order = 0

  for (const block of blocks) {
    if (block.kind !== 'text' || block.generated === 'summary') continue
    if (block.style === 'heading') section++
    for (const text of sentenceLines(block.text)) {
      const { terms, signature } = termsOf(text)
      if (!signature || seen.has(signature)) continue
      const point = { text, terms, section, order: order++, weight: block.style === 'highlight' ? 1.25 : 0 }
      // Treat headings as context when there is body text, and use them for an outline-only note.
      if (block.style === 'heading') headings.push(point)
      else {
        seen.add(signature)
        candidates.push(point)
      }
    }
  }

  const input = candidates.length ? candidates : headings
  const frequencies = new Map<string, number>()
  const sectionCount = new Set(input.map(point => point.section)).size
  const limit = Math.min(5, Math.max(2, Math.ceil(input.length / 3), sectionCount))
  for (const point of input) {
    for (const term of point.terms) frequencies.set(term, (frequencies.get(term) ?? 0) + 1)
  }

  const remaining = input.map(point => {
    const topicWeight = [...point.terms].reduce((total, term) => total + Math.log1p(frequencies.get(term) ?? 0), 0) / point.terms.size
    const detail = Math.min(point.terms.size, 12) * 0.075
    return { ...point, score: topicWeight + detail + point.weight + 0.45 / (1 + point.order) }
  })
  const selected: Candidate[] = []
  const selectedSections = new Set<number>()
  const rank = (point: typeof remaining[number]) => point.score + (selectedSections.has(point.section) ? 0 : 1)

  while (remaining.length && selected.length < limit) {
    remaining.sort((a, b) => rank(b) - rank(a) || a.order - b.order)
    const distinct = remaining.findIndex(next => selected.every(point => overlap(point.terms, next.terms) < 0.75))
    if (distinct < 0) break
    const [next] = remaining.splice(distinct, 1)
    selected.push(next)
    selectedSections.add(next.section)
  }

  return selected.sort((a, b) => a.order - b.order).map(point => compact(point.text))
}

