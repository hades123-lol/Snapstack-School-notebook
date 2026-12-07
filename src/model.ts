export const colors = ['violet', 'blue', 'mint', 'peach', 'pink'] as const

export type Subject = { id: string; name: string; color: typeof colors[number] }
export type TextStyle = 'text' | 'heading' | 'subheading' | 'bullet' | 'numbered' | 'check' | 'highlight' | 'quote' | 'callout' | 'code' | 'table' | 'divider'
export const fonts = ['sans', 'round', 'poppins', 'lexend', 'atkinson', 'grotesk', 'serif', 'book', 'slab', 'elegant', 'hand', 'neat', 'script', 'comic', 'mono'] as const
export const textColors = ['red', 'orange', 'green', 'teal', 'blue', 'violet', 'pink', 'gray'] as const
export const markColors = ['yellow', 'green', 'blue', 'pink', 'orange', 'violet'] as const
export type FontKey = typeof fonts[number]
export type TextColor = typeof textColors[number]
export type MarkColor = typeof markColors[number]
export type Align = 'left' | 'center' | 'right' | 'justify'
export type TextBlock = {
  id: string; kind: 'text'; style: TextStyle; text: string; checked?: boolean; generated?: 'summary'
  font?: FontKey; size?: number; color?: TextColor; mark?: MarkColor
  bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; align?: Align; num?: number
}
export type ScanBlock = { id: string; kind: 'scan'; file: string; name: string }
export type Block = TextBlock | ScanBlock
export type Note = { id: string; subjectId: string; title: string; tags: string[]; pinned: boolean; updatedAt: number; blocks: Block[] }
export type CardKind = 'basic' | 'cloze' | 'choice' | 'identify' | 'truefalse'
export type Flashcard = {
  id: string; noteId: string; prompt: string; answer: string; dueAt: number; reviewedAt: number; streak: number
  kind?: CardKind; choices?: string[]; hint?: string
}
export type TrashedNote = { note: Note; deletedAt: number }
export type Library = { version: 1; subjects: Subject[]; notes: Note[]; cards?: Flashcard[]; trash?: TrashedNote[] }

export const id = () => crypto.randomUUID()
export const textBlock = (style: TextStyle = 'text', text = ''): TextBlock => ({ id: id(), kind: 'text', style, text })
export const titleOf = (note: Note) => note.title.trim() || 'Untitled note'

export function startingLibrary(): Library {
  const today = new Date()
  today.setHours(9, 0, 0, 0)
  const subjects: Subject[] = [
    { id: 'general', name: 'General', color: 'violet' },
    { id: 'science', name: 'Science', color: 'mint' },
    { id: 'math', name: 'Mathematics', color: 'blue' },
    { id: 'english', name: 'English', color: 'peach' },
  ]
  return {
    version: 1,
    subjects,
    notes: [{
      id: 'welcome',
      subjectId: 'general',
      title: 'Welcome to Snapstack',
      tags: ['Getting started'],
      pinned: true,
      updatedAt: today.getTime(),
      blocks: [
        textBlock('text', 'Edit this example or tap New note to start your own. Everything stays on this device.'),
        textBlock('heading', 'First steps'),
        textBlock('check', 'Add a subject for each class'),
        textBlock('check', 'Scan a slide or page to turn it into text'),
        textBlock('check', 'Try the format bar: fonts, sizes, colors and highlights'),
        textBlock('check', 'Make flashcards and quiz yourself in Study'),
        { ...textBlock('callout', 'Tip: Photograph pages in good light and crop close to the text for the cleanest scan.'), mark: undefined },
        textBlock('subheading', 'Make it yours'),
        { ...textBlock('quote', 'Learning is not attained by chance; it must be sought with ardor.'), italic: true },
      ],
    }],
  }
}

export function shortDate(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(timestamp)
}

export function longDate(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric', year: 'numeric' }).format(timestamp)
}

/** A short line for the notes list that says what kind of content is inside, not just its first characters. */
export function excerpt(note: Note) {
  const texts = note.blocks.filter((block): block is TextBlock => block.kind === 'text' && Boolean(block.text.trim()) && block.style !== 'divider')
  const first = texts.find(block => block.style !== 'heading' && block.style !== 'subheading') ?? texts[0]
  if (!first) return note.blocks.some(block => block.kind === 'scan') ? 'Scanned pages' : 'Empty note'
  if (first.style === 'table') {
    const rows = first.text.split('\n').filter(row => row.trim())
    const head = rows[0].split('\t').map(cell => cell.trim()).filter(Boolean).slice(0, 4).join(', ')
    return `Table · ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}${head ? ' · ' + head : ''}`
  }
  if (first.style === 'bullet' || first.style === 'numbered' || first.style === 'check') {
    const run: TextBlock[] = []
    for (const block of texts.slice(texts.indexOf(first))) { if (block.style !== first.style) break; run.push(block) }
    return `${run.length} ${run.length === 1 ? 'item' : 'items'} · ${run.slice(0, 3).map(block => block.text.trim()).join(', ')}`
  }
  return first.text
}




