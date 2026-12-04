export const colors = ['violet', 'blue', 'mint', 'peach', 'pink'] as const

export type Subject = { id: string; name: string; color: typeof colors[number] }
export type TextStyle = 'text' | 'heading' | 'bullet' | 'check' | 'highlight' | 'table'
export type TextBlock = { id: string; kind: 'text'; style: TextStyle; text: string; checked?: boolean; generated?: 'summary' }
export type ScanBlock = { id: string; kind: 'scan'; file: string; name: string }
export type Block = TextBlock | ScanBlock
export type Note = { id: string; subjectId: string; title: string; tags: string[]; pinned: boolean; updatedAt: number; blocks: Block[] }
export type Flashcard = { id: string; noteId: string; prompt: string; answer: string; dueAt: number; reviewedAt: number; streak: number }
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
        textBlock('text', 'Edit this example or choose New note to start your own.'),
        textBlock('heading', 'First steps'),
        textBlock('check', 'Create a notebook for a subject'),
        textBlock('check', 'Scan a slide to add its text to your note'),
        textBlock('check', 'Export a note as a PDF'),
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

export function excerpt(note: Note) {
  return note.blocks.find((block): block is TextBlock => block.kind === 'text' && Boolean(block.text.trim()))?.text
    || (note.blocks.some(block => block.kind === 'scan') ? 'Scanned pages' : 'Empty note')
}




