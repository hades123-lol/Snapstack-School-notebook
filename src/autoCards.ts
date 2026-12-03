import type { Flashcard, Note } from './model'

export type CardIdea = Pick<Flashcard, 'prompt' | 'answer'>

const stop = new Set((
  'a an and are as at be been but by can could does each for from get has have how into is it its more most of on or other ' +
  'our so some such than that the their them then there these they this those to use used uses using was were what when ' +
  'where which who why will with would you your ang ay dahil din dito doon hanggang higit ito iyan kanilang kung may mga ' +
  'mula natin nang naman ng niya nila para rin sa sila tayo tulad yung'
).split(' '))

const normalized = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim()
export const cardKey = (card: CardIdea) => normalized(card.prompt)
const wordsOf = (text: string) => Array.from(text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}’'-]*/gu))
const isKeyword = (word: string) => word.length >= 3 && /\p{L}/u.test(word) && !stop.has(word.toLowerCase())
const sentences = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'sentence' }) : undefined

function hide(text: string, start: number, answer: string): CardIdea | undefined {
  const prompt = text.slice(0, start) + '___' + text.slice(start + answer.length)
  if (normalized(prompt).includes(normalized(answer))) return
  return { prompt, answer }
}

export function suggestFlashcards(note: Note, existing: Flashcard[]): CardIdea[] {
  const lines = new Map<string, { text: string; weight: number }>()
  for (const block of note.blocks) {
    if (block.kind !== 'text' || block.generated || block.style === 'heading' || block.style === 'check') continue
    for (const line of block.text.split(/\r?\n+/u)) {
      const clean = line.trim().replace(/^(?:[•▪●]\s*|[-*]\s+|\d+[.)]\s+)/u, '').replace(/\s+/gu, ' ')
      const parts = sentences ? [...sentences.segment(clean)].map(part => part.segment.trim()) : clean.split(/(?<=[.!?])\s+/u)
      for (const text of parts) {
        if (text.length < 4 || text.length > 300 || /___|\?$/u.test(text)) continue
        const key = normalized(text)
        const weight = block.style === 'highlight' ? 2 : 0
        if (weight >= (lines.get(key)?.weight ?? -1)) lines.set(key, { text, weight })
      }
    }
  }

  const frequencies = new Map<string, number>()
  for (const { text } of lines.values()) {
    for (const word of new Set(wordsOf(text).map(match => match[0].toLowerCase()))) {
      if (isKeyword(word)) frequencies.set(word, (frequencies.get(word) ?? 0) + 1)
    }
  }

  const ranked = [...lines.values()].flatMap(({ text, weight }, index) => {
    const formula = text.match(/^([^=]{1,45})\s*=\s*(.{1,85})$/u)
    if (formula) {
      const answer = formula[2].trim()
      const prompt = formula[1].trim() + ' = ___'
      if (answer && !normalized(prompt).includes(normalized(answer))) return [{ card: { prompt, answer }, score: weight + 3.5, index }]
    }
    const definition = text.match(/^(.{3,56}?)\s+(?:is|are|means|refers to|ay)\s+\S/iu)
    if (definition && wordsOf(definition[1]).length <= 6 && wordsOf(definition[1]).some(word => isKeyword(word[0]))) {
      const article = definition[1].match(/^(?:the|an?|ang|si)\s+/iu)?.[0].length ?? 0
      const card = hide(text, article, definition[1].slice(article))
      if (card) return [{ card, score: weight + 3, index }]
    }
    const words = wordsOf(text)
    if (words.length < 5) return []
    const terms = words.flatMap((match, i) => {
      const word = match[0]
      if (!isKeyword(word)) return []
      const next = words[i + 1]?.[0]
      const phrase = next && isKeyword(next) && /^[\p{Lu}]/u.test(word) && /^[\p{Lu}]/u.test(next)
        && text.slice(match.index + word.length, words[i + 1].index) === ' '
        ? word + ' ' + next : word
      const card = hide(text, match.index, phrase)
      const count = frequencies.get(word.toLowerCase()) ?? 1
      const score = (phrase !== word ? 1 : 0) + Math.min(word.length, 12) * 0.12
        + Math.min(count, 4) * 0.42 + (i > 0 ? 0.15 : 0)
      return card ? [{ card, score }] : []
    }).sort((a, b) => b.score - a.score)
    const best = terms[0]
    return best ? [{ card: best.card, score: best.score + weight, index }] : []
  }).sort((a, b) => b.score - a.score || a.index - b.index)

  const seen = new Set(existing.filter(card => card.noteId === note.id).map(cardKey))
  const answers = new Set<string>()
  return ranked.filter(({ card }) => {
    const key = cardKey(card)
    const answer = normalized(card.answer)
    if (seen.has(key) || answers.has(answer)) return false
    seen.add(key)
    answers.add(answer)
    return true
  }).slice(0, 8).sort((a, b) => a.index - b.index).map(({ card }) => card)
}

