import { colors, fonts, markColors, textColors, id, type Block, type Flashcard, type Library, type Note, type Subject, type TrashedNote } from './model'
import { discardScans, readScan, saveScan } from './storage'

export const backupLimit = 96 * 1024 * 1024
const format = 'snapstack-backup'
const packFormat = 'snapstack-study-pack'
type BackupFormat = typeof format | typeof packFormat

type Backup = { format: BackupFormat; library: Library; images: Record<string, string> }
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const isString = (value: unknown): value is string => typeof value === 'string'
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value < 8.64e15
function list<T>(value: unknown, check: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.every(check)
}
function isBlock(value: unknown): value is Block {
  if (!isObject(value) || !isString(value.id)) return false
  if (value.kind === 'scan') return isString(value.file) && isString(value.name)
  const flag = (key: string) => value[key] === undefined || typeof value[key] === 'boolean'
  return value.kind === 'text' && isString(value.text)
    && ['text', 'heading', 'subheading', 'bullet', 'numbered', 'check', 'highlight', 'quote', 'callout', 'code', 'table', 'divider'].includes(String(value.style))
    && flag('checked') && flag('bold') && flag('italic') && flag('underline') && flag('strike')
    && (value.generated === undefined || value.generated === 'summary')
    && (value.font === undefined || fonts.some(font => font === value.font))
    && (value.color === undefined || textColors.some(color => color === value.color))
    && (value.mark === undefined || markColors.some(color => color === value.mark))
    && (value.align === undefined || ['left', 'center', 'right', 'justify'].includes(String(value.align)))
    && (value.size === undefined || (typeof value.size === 'number' && value.size >= 8 && value.size <= 96))
    && (value.num === undefined || (typeof value.num === 'number' && Number.isInteger(value.num) && value.num >= 0))
}
function isSubject(value: unknown): value is Subject {
  return isObject(value) && isString(value.id) && isString(value.name)
    && colors.some(color => color === value.color)
}
function isNote(value: unknown): value is Note {
  return isObject(value) && isString(value.id) && isString(value.subjectId) && isString(value.title)
    && list(value.tags, isString) && typeof value.pinned === 'boolean' && isTime(value.updatedAt) && list(value.blocks, isBlock)
}
function isCard(value: unknown): value is Flashcard {
  return isObject(value) && isString(value.id) && isString(value.noteId) && isString(value.prompt) && isString(value.answer)
    && isTime(value.dueAt) && isTime(value.reviewedAt) && typeof value.streak === 'number'
    && Number.isInteger(value.streak) && value.streak >= 0
    && (value.kind === undefined || ['basic', 'cloze', 'choice', 'identify', 'truefalse'].includes(String(value.kind)))
    && (value.choices === undefined || (Array.isArray(value.choices) && value.choices.length <= 8 && value.choices.every(isString)))
    && (value.hint === undefined || isString(value.hint))
}
function isTrash(value: unknown): value is TrashedNote {
  return isObject(value) && isNote(value.note) && isTime(value.deletedAt)
}
const allNotes = (library: Library) => [...library.notes, ...(library.trash ?? []).map(entry => entry.note)]
const scanNames = (library: Library) => new Set(allNotes(library).flatMap(note =>
  note.blocks.flatMap(block => block.kind === 'scan' ? [block.file] : [])))

async function encode(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const chunks: string[] = []
  for (let offset = 0; offset < bytes.length; offset += 16384) chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 16384)))
  return btoa(chunks.join(''))
}

export async function makeBackup(library: Library, kind: BackupFormat = format): Promise<Blob> {
  const images: Record<string, string> = Object.create(null)
  let estimated = new Blob([JSON.stringify(library)]).size
  for (const file of scanNames(library)) {
    const image = await readScan(file)
    estimated += Math.ceil(image.size / 3) * 4 + file.length * 2
    if (estimated > backupLimit) throw new Error('This notebook is too large for a single backup (96 MB).')
    images[file] = await encode(image)
  }
  const output = new Blob([JSON.stringify({ format: kind, library, images } satisfies Backup)], { type: 'application/json' })
  if (output.size > backupLimit) throw new Error('This notebook is too large for a single backup (96 MB).')
  return output
}

async function readBackup(file: File, expected: BackupFormat = format): Promise<Backup> {
  const chooseFile = expected === packFormat ? 'Choose a Snapstack study pack file.' : 'Choose a Snapstack backup JSON file.'
  if (file.size > backupLimit) throw new Error('This backup is larger than 96 MB.')
  let raw: unknown
  try { raw = JSON.parse(await file.text()) } catch { throw new Error(chooseFile) }
  if (!isObject(raw) || raw.format !== expected || !isObject(raw.library) || !isObject(raw.images)) throw new Error(chooseFile)
  const value = raw.library
  if (value.version !== 1 || !list(value.subjects, isSubject) || !list(value.notes, isNote)
    || (value.cards !== undefined && !list(value.cards, isCard))
    || (value.trash !== undefined && !list(value.trash, isTrash))) throw new Error('This backup contains invalid notebook data.')
  const library: Library = { version: 1, subjects: value.subjects, notes: value.notes, cards: value.cards, trash: value.trash }
  const notes = allNotes(library)
  const subjectIds = new Set(library.subjects.map(subject => subject.id))
  if (subjectIds.size !== library.subjects.length || new Set(notes.map(note => note.id)).size !== notes.length
    || notes.some(note => !subjectIds.has(note.subjectId))) throw new Error('This backup has conflicting notes or subjects.')
  const images: Record<string, string> = Object.create(null)
  for (const name of scanNames(library)) {
    const image = raw.images[name]
    if (typeof image !== 'string' || !image.startsWith('/9j/')) throw new Error('A scanned image is missing or damaged in this backup.')
    images[name] = image
  }
  return { format: expected, library, images }
}

export async function restoreBackup(file: File, current: Library, persist: (library: Library) => Promise<void>, kind: BackupFormat = format) {
  const source = await readBackup(file, kind)
  const noteIds = new Map(allNotes(source.library).map(note => [note.id, id()]))
  const subjectIds = new Map<string, string>()
  const subjects = [...current.subjects]
  for (const subject of source.library.subjects) {
    let match = subjects.find(item => item.name.trim().toLowerCase() === subject.name.trim().toLowerCase())
    if (!match) { match = { ...subject, id: id() }; subjects.push(match) }
    subjectIds.set(subject.id, match.id)
  }
  const firstSubject = subjects[0]
  if (!firstSubject && noteIds.size) throw new Error('This backup does not contain a subject for its notes.')
  const scans = new Map<string, string>()
  try {
    for (const [name, content] of Object.entries(source.images)) {
      const value = id() + '.jpg'
      scans.set(name, value)
      const decoded = atob(content)
      const bytes = Uint8Array.from(decoded, character => character.charCodeAt(0))
      await saveScan(value, new Blob([bytes], { type: 'image/jpeg' }))
    }
    function copyNote(note: Note): Note {
      return {
        ...note,
        id: noteIds.get(note.id)!,
        subjectId: subjectIds.get(note.subjectId) ?? firstSubject.id,
        blocks: note.blocks.map(block => block.kind === 'text' ? { ...block, id: id() } :
          { ...block, id: id(), file: scans.get(block.file)! }),
      }
    }
    const library: Library = {
      version: 1,
      subjects,
      notes: [...current.notes, ...source.library.notes.map(copyNote)],
      trash: [...(current.trash ?? []), ...(source.library.trash ?? []).map(entry => ({ ...entry, note: copyNote(entry.note) }))],
      cards: [...(current.cards ?? []), ...(source.library.cards ?? []).flatMap(card => {
        const noteId = noteIds.get(card.noteId)
        return noteId ? [{ ...card, id: id(), noteId, ...(kind === packFormat ? { dueAt: Date.now(), reviewedAt: 0, streak: 0 } : {}) }] : []
      })],
    }
    await persist(library)
    return library
  } catch (error) {
    await discardScans([...scans.values()])
    throw error
  }
}


export function studyPackContents(library: Library, selection: ReadonlySet<string>, photos: boolean): Library {
  const notes = library.notes.filter(note => selection.has(note.id)).map(note => ({
    ...note, pinned: false, blocks: note.blocks.filter(block => photos || block.kind === 'text'),
  }))
  const subjectIds = new Set(notes.map(note => note.subjectId))
  const cards = (library.cards ?? []).filter(card => selection.has(card.noteId))
    .map(card => ({ ...card, reviewedAt: 0, dueAt: 0, streak: 0 }))
  return { version: 1, notes, subjects: library.subjects.filter(subject => subjectIds.has(subject.id)), cards }
}

export function makeStudyPack(library: Library) {
  return makeBackup(library, packFormat)
}

export async function inspectStudyPack(file: File) {
  const { library } = await readBackup(file, packFormat)
  const noteIds = new Set(library.notes.map(note => note.id))
  if (!library.notes.length || library.trash?.length || library.cards?.some(card => !noteIds.has(card.noteId))) {
    throw new Error('This study pack contains invalid notes or flashcards.')
  }
  return library
}
