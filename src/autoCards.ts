import type { CardKind, Flashcard, Note } from './model'

export type CardIdea = Pick<Flashcard, 'prompt' | 'answer'> & { kind?: CardKind; hint?: string }
export const kindLabels: Record<CardKind, string> = { basic: 'Question', cloze: 'Fill in the blank', identify: 'Identify the term', choice: 'Multiple choice', truefalse: 'True or false' }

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
  return { prompt, answer, kind: 'cloze' }
}

export function suggestFlashcards(note: Note, existing: Flashcard[]): CardIdea[] {
  const lines = new Map<string, { text: string; weight: number }>()
  const extra: { card: CardIdea; score: number; index: number }[] = []
  const flat: { text: string; style: string; block: number }[] = []
  note.blocks.forEach((block, blockIndex) => {
    if (block.kind !== 'text' || block.generated || block.style === 'check' || block.style === 'divider' || block.style === 'table') return
    for (const line of block.text.split(/\r?\n+/u)) {
      const clean = line.trim().replace(/^(?:[•▪●]\s*|[-*]\s+|\d+[.)]\s+)/u, '').replace(/\s+/gu, ' ')
      if (clean) flat.push({ text: clean, style: block.style, block: blockIndex })
    }
  })
  const shortEnough = (text: string, max: number) => text.length >= 2 && text.length <= max

  flat.forEach((entry, at) => {
    const { text, style } = entry
    // Heading → what the notes say about it
    if (style === 'heading' || style === 'subheading') {
      const body = flat.slice(at + 1).filter(item => item.style !== 'heading' && item.style !== 'subheading').slice(0, 1)[0]
      const next = flat[at + 1]
      if (body && next && next.style !== 'heading' && next.style !== 'subheading' && text.length >= 4 && wordsOf(text).length <= 8
        && !/^(?:slide|page|notes?)\s*\d*$/iu.test(text) && shortEnough(body.text, 220) && body.text.length > 12) {
        extra.push({ card: { prompt: 'What do your notes say about “' + text.replace(/:$/u, '') + '”?', answer: body.text, kind: 'basic' }, score: 1.6, index: at })
      }
      return
    }
    // Question line followed by its answer line
    if (/\?$/u.test(text) && text.length >= 8 && flat[at + 1] && !/\?$/u.test(flat[at + 1].text) && !['heading', 'subheading'].includes(flat[at + 1].style) && shortEnough(flat[at + 1].text, 260)) {
      extra.push({ card: { prompt: text, answer: flat[at + 1].text.replace(/^(?:a|ans|answer)\s*[:.-]\s*/iu, ''), kind: 'basic' }, score: 5, index: at })
    }
    // "Term: definition" and "Term - definition"
    const pair = text.match(/^([^:–—\-]{2,50}?)\s*(?::|\s[–—-]\s)\s*(.{6,240})$/u)
    if (pair && wordsOf(pair[1]).length <= 5 && !/[.!?]$/u.test(pair[1]) && !/^(?:note|tip|example|ex|remember|reminder|q|a)$/iu.test(pair[1].trim())) {
      const term = pair[1].trim(), rest = pair[2].trim()
      if (wordsOf(rest).length >= 4 && !normalized(rest).includes(normalized(term))) {
        extra.push({ card: { prompt: rest, answer: term, kind: 'identify' }, score: 6.5, index: at })
      } else if (wordsOf(rest).length >= 1 && !normalized(rest).includes(normalized(term))) {
        extra.push({ card: { prompt: term + ': ___', answer: rest, kind: 'cloze' }, score: 5, index: at })
      }
    }
  })

  for (const block of note.blocks) {
    if (block.kind !== 'text' || block.generated || block.style === 'heading' || block.style === 'subheading' || block.style === 'check' || block.style === 'divider' || block.style === 'table') continue
    for (const line of block.text.split(/\r?\n+/u)) {
      const clean = line.trim().replace(/^(?:[•▪●]\s*|[-*]\s+|\d+[.)]\s+)/u, '').replace(/\s+/gu, ' ')
      const parts = sentences ? [...sentences.segment(clean)].map(part => part.segment.trim()) : clean.split(/(?<=[.!?])\s+/u)
      for (const text of parts) {
        if (text.length < 4 || text.length > 300 || /___|\?$/u.test(text)) continue
        const key = normalized(text)
        const weight = block.style === 'highlight' || block.mark || block.bold ? 2 : 0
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
      if (answer && !normalized(prompt).includes(normalized(answer))) return [{ card: { prompt, answer, kind: 'cloze' as const }, score: weight + 3.5, index }]
    }
    const definition = text.match(/^(.{3,56}?)\s+(?:is|are|means|refers to|ay)\s+\S/iu)
    if (definition && wordsOf(definition[1]).length <= 6 && wordsOf(definition[1]).some(word => isKeyword(word[0]))) {
      const article = definition[1].match(/^(?:the|an?|ang|si)\s+/iu)?.[0].length ?? 0
      const card = hide(text, article, definition[1].slice(article))
      if (card) return [{ card: article === 0 && card.prompt.startsWith('___') ? { ...card, kind: 'identify' as const } : card, score: weight + 3, index }]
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
      const score = (phrase !== word ? 1 : 0) + (/^\d{2,4}$/u.test(word) ? 1.1 : 0) + Math.min(word.length, 12) * 0.12
        + Math.min(count, 4) * 0.42 + (i > 0 ? 0.15 : 0)
      return card ? [{ card, score }] : []
    }).sort((a, b) => b.score - a.score)
    const best = terms[0]
    return best ? [{ card: best.card, score: best.score + weight, index }] : []
  }).concat(extra.map(item => ({ ...item, card: item.card as { prompt: string; answer: string } & CardIdea }))).sort((a, b) => b.score - a.score || a.index - b.index)

  const seen = new Set(existing.filter(card => card.noteId === note.id).map(cardKey))
  const answers = new Set<string>()
  return ranked.filter(({ card }) => {
    const key = cardKey(card)
    const answer = normalized(card.answer)
    if (seen.has(key) || answers.has(answer)) return false
    seen.add(key)
    answers.add(answer)
    return true
  }).slice(0, 14).sort((a, b) => a.index - b.index).map(({ card }) => card)
}

