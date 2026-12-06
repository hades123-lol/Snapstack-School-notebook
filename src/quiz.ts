import type { Flashcard } from './model'

export type StudyMode = 'mixed' | 'type' | 'choice' | 'truefalse' | 'flip'
export type QuestionType = 'flip' | 'type' | 'choice' | 'truefalse'
export type Question =
  | { type: 'flip' | 'type' }
  | { type: 'choice'; choices: string[] }
  | { type: 'truefalse'; statement: string; truth: boolean }

export const modeLabels: Record<StudyMode, { label: string; hint: string }> = {
  mixed: { label: 'Mixed quiz', hint: 'A bit of everything' },
  type: { label: 'Type the answer', hint: 'Identification' },
  choice: { label: 'Multiple choice', hint: 'Pick from four' },
  truefalse: { label: 'True or false', hint: 'Quick judgment' },
  flip: { label: 'Flip cards', hint: 'Think, then reveal' },
}

export const squash = (text: string) => text.normalize('NFKD').replace(/[̀-ͯ]/gu, '').toLowerCase()
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\b(?:the|a|an|ang|ng)\b/gu, ' ').replace(/\s+/gu, ' ').trim()

function distance(a: string, b: string) {
  if (a === b) return 0
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1))
      previous = keep
    }
  }
  return row[b.length]
}

/** How alike two answers are, from 0 to 1. Short answers use edit distance; long ones compare shared words. */
export function similarity(a: string, b: string) {
  const x = squash(a), y = squash(b)
  if (!x || !y) return 0
  if (x === y) return 1
  if (Math.max(x.length, y.length) <= 40) return 1 - distance(x, y) / Math.max(x.length, y.length)
  const left = new Set(x.split(' ')), right = new Set(y.split(' '))
  const shared = [...left].filter(word => right.has(word)).length
  if (!shared) return 0
  const precision = shared / left.size, recall = shared / right.size
  return 2 * precision * recall / (precision + recall)
}

export type Verdict = 'exact' | 'close' | 'wrong'
export function judge(response: string, answer: string): Verdict {
  const score = similarity(response, answer)
  if (score === 1) return 'exact'
  const short = Math.max(squash(response).length, squash(answer).length) <= 40
  return score >= (short ? 0.8 : 0.72) ? 'close' : 'wrong'
}

export function hintFor(card: Flashcard) {
  if (card.hint) return card.hint
  const words = card.answer.trim().split(/\s+/u)
  if (words.length > 1) return words.length + ' words, starting with “' + words[0].slice(0, 1) + '”'
  return card.answer.length + ' letters, starting with “' + card.answer.slice(0, 1) + '”'
}

export function seeded(key: string) {
  let h = 1779033703 ^ key.length
  for (let i = 0; i < key.length; i++) { h = Math.imul(h ^ key.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19 }
  let a = h >>> 0
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0
    let t = Math.imul(a ^ a >>> 15, 1 | a)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

export function shuffled<T>(items: T[], random: () => number = Math.random) {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const shape = (text: string) => /^[\d.,%\s-]+$/u.test(text) ? 'number' : text.trim().split(/\s+/u).length > 3 ? 'long' : 'term'

/** Other answers in the notebook that look similar enough to be believable wrong options. */
function distractors(card: Flashcard, pool: Flashcard[], random: () => number, count: number) {
  const target = squash(card.answer)
  const seen = new Set([target])
  const same = shape(card.answer)
  const candidates = pool.filter(other => other.id !== card.id && other.answer.length <= 90).filter(other => {
    const key = squash(other.answer)
    if (!key || seen.has(key) || similarity(other.answer, card.answer) > 0.85) return false
    seen.add(key)
    return true
  })
  const alike = shuffled(candidates.filter(other => shape(other.answer) === same), random)
  const rest = shuffled(candidates.filter(other => shape(other.answer) !== same), random)
  const sameNote = (list: Flashcard[]) => [...list.filter(other => other.noteId === card.noteId), ...list.filter(other => other.noteId !== card.noteId)]
  return [...sameNote(alike), ...sameNote(rest)].slice(0, count).map(other => other.answer.trim())
}

function numberTwist(answer: string, random: () => number) {
  const match = answer.match(/-?\d+(?:\.\d+)?/u)
  if (!match) return undefined
  const value = Number(match[0])
  const delta = Math.max(1, Math.round(Math.abs(value) * (0.1 + random() * 0.4))) * (random() < 0.5 ? -1 : 1)
  const next = Number.isInteger(value) ? String(value + delta) : (value + delta).toFixed(1)
  return answer.replace(match[0], next)
}

export function buildQuestion(card: Flashcard, pool: Flashcard[], mode: StudyMode, key: string): Question {
  const random = seeded(card.id + key)
  const stored = card.choices?.filter(Boolean) ?? []
  const canChoice = () => {
    if (card.answer.length > 90) return undefined
    if (stored.length >= 2) return shuffled([...new Set([card.answer, ...stored])], random)
    const wrong = distractors(card, pool, random, 3)
    if (wrong.length >= 2) return shuffled([card.answer.trim(), ...wrong], random)
    const twisted = numberTwist(card.answer, random)
    return twisted ? shuffled([card.answer.trim(), twisted, ...wrong], random) : undefined
  }
  const canTrueFalse = (): Question | undefined => {
    if (card.answer.length > 90) return undefined
    const truth = random() < 0.5
    let shown = card.answer.trim()
    if (!truth) {
      const other = distractors(card, pool, random, 1)[0] ?? numberTwist(card.answer, random)
      if (!other) return undefined
      shown = other
    }
    const statement = card.prompt.includes('___') ? card.prompt.replace('___', shown) : card.prompt.replace(/\s+$/u, '') + '  →  ' + shown
    return { type: 'truefalse', statement, truth }
  }
  const make = (type: QuestionType): Question => {
    if (type === 'choice') { const choices = canChoice(); if (choices) return { type, choices } }
    if (type === 'truefalse') { const tf = canTrueFalse(); if (tf) return tf }
    return { type: type === 'flip' ? 'flip' : 'type' }
  }
  if (mode !== 'mixed') return make(mode)
  const roll = random()
  const kindPreference: QuestionType = card.kind === 'identify' ? 'type' : card.kind === 'truefalse' ? 'truefalse' : card.kind === 'choice' ? 'choice' : 'choice'
  if (card.answer.length > 60) return make(roll < 0.5 ? 'flip' : 'type')
  if (roll < 0.4) return make(kindPreference)
  if (roll < 0.68) return make('type')
  if (roll < 0.88) return make('truefalse')
  return make('flip')
}
