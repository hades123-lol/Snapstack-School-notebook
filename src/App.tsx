import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Archive, BookOpen, BookOpenCheck, Check, ChevronDown, ChevronLeft, CircleHelp, CloudOff, Download, FileText, HardDrive, LibraryBig, LoaderCircle, Menu as MenuIcon, Pin, Plus, NotebookPen, PackageOpen, ScanLine, Search, Settings as SettingsIcon, Smartphone, Sparkles, Trash2, X } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Editor, Menu } from './Editor'
import { Export } from './Export'
import { Ocr } from './Ocr'
import { Scanner, ScanPicker } from './Scanner'
import { ScanToText } from './ScanToText'
import { LecturePicker } from './LecturePicker'
import { Templates } from './Templates'
import { StudyPacks } from './StudyPacks'
import { clearShareLink, getSharedPhotos } from './sharedPhotos'
import { DraftCard } from './DraftCard'
import { useScanDraft } from './useScanDraft'
import type { ScanDraft } from './scanDraft'
import { NoteSummary } from './NoteSummary'
import { FlashcardEditor, Study } from './Study'
import { AutoCards } from './FlashcardGenerator'
import { cardKey, type CardIdea } from './autoCards'
import { Trash } from './Trash'
import { BackupDialog } from './BackupDialog'
import { restoreBackup } from './backup'
import { colors, excerpt, id, shortDate, textBlock, titleOf, type Block, type Flashcard, type Library, type Note, type ScanBlock, type Subject, type TextBlock, type TextStyle } from './model'
import { openLibrary, pruneScans, readScan, retireScan, saveLibrary, saveScan } from './storage'
import { asset, Modal, Select, StartupIntro } from './ui'
import { subjectHex } from './format'
import { InfoDialog, InfoLinks, Welcome, type InfoPage } from './Onboarding'
import { Settings as SettingsDialog } from './SettingsDialog'
import { applySettings, getSettings, watchSystemTheme } from './settings'
import { summarizeBlocks } from './summary'
import { findText, matchSnippet } from './noteSearch'
import type { TextResult } from './recognize'

type NoteUndo = { note: string } & (
  { kind: 'remove'; block: TextBlock; index: number; next?: string } |
  { kind: 'scan'; blocks: string[] }
)

type View = 'all' | 'pinned' | string
type ScanTarget = { note?: string; after: string | null; mode: 'text' | 'picture'; lecture?: boolean; inserted?: string[]; replace?: ScanBlock }
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
type SaveState = 'loading' | 'saved' | 'saving' | 'temporary' | 'error'

const narrowScreen = '(max-width: 780px)'

function installIsStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
}

const startedKey = 'snapstack:started'

export function App() {
  const [introDone, setIntroDone] = useState(false)
  const [started, setStarted] = useState(() => {
    try { return localStorage.getItem(startedKey) === 'yes' }
    catch { return false }
  })
  const [info, setInfo] = useState<InfoPage>()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const infoTrigger = useRef<HTMLButtonElement>(null)
  const finishIntro = useCallback(() => setIntroDone(true), [])

  function openInfo(page: InfoPage, trigger: HTMLButtonElement) {
    infoTrigger.current = trigger
    setInfo(page)
  }

  function closeInfo() {
    setInfo(undefined)
    requestAnimationFrame(() => infoTrigger.current?.focus())
  }

  function startNotebook() {
    try { localStorage.setItem(startedKey, 'yes') }
    catch { /* The notebook can still open when storage is unavailable. */ }
    setStarted(true)
  }
  const libraryRef = useRef<Library | null>(null)
  const storageAvailable = useRef(false)
  const pendingSave = useRef(0)
  const notebookWrite = useRef<Promise<void> | undefined>(undefined)
  const scanDraft = useScanDraft()
  const [discardDraft, setDiscardDraft] = useState(false)
  const navigationToggle = useRef<HTMLButtonElement>(null)
  const navigationClose = useRef<HTMLButtonElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const listScroll = useRef(0)
  const [library, setLibrary] = useState<Library>()
  const [saveState, setSaveState] = useState<SaveState>('loading')
  const [problem, setProblem] = useState('')
  const [view, setView] = useState<View>('all')
  const [selected, setSelected] = useState<string>()
  const [activeBlock, setActiveBlock] = useState<string | null>(null)
  const [undo, setUndo] = useState<NoteUndo>()
  const [undoMessage, setUndoMessage] = useState<{ note: string; text: string }>()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('recent')
  const [mobileNote, setMobileNote] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [subjectDialog, setSubjectDialog] = useState<Subject | 'new'>()
  const [subjectName, setSubjectName] = useState('')
  const [subjectColor, setSubjectColor] = useState<Subject['color']>('violet')
  const [subjectError, setSubjectError] = useState('')
  const [deleteNote, setDeleteNote] = useState<Note>()
  const [deleteSubject, setDeleteSubject] = useState<{ subject: Subject; destination: string }>()
  const [scanTarget, setScanTarget] = useState<ScanTarget>()
  const [scanFiles, setScanFiles] = useState<File[]>()
  const [scanConfirmation, setScanConfirmation] = useState<{ note: string; block: string; message: string }>()
  const [ocr, setOcr] = useState<{ note: string; scan: ScanBlock }>()
  const [exportOpen, setExportOpen] = useState(false)
  const [noteSummary, setNoteSummary] = useState<{ note: Note; points: string[] }>()
  const [featurePanel, setFeaturePanel] = useState<'trash' | 'backup' | 'packs'>()
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [sharedPhotos, setSharedPhotos] = useState<Awaited<ReturnType<typeof getSharedPhotos>>>()
  const [acceptingShare, setAcceptingShare] = useState(false)
  const [generator, setGenerator] = useState<{ note?: string; subject?: string }>()
  const [studyFocus, setStudyFocus] = useState<{ note: string; subject: string }>()
  const [cardDraft, setCardDraft] = useState<{ note: Note; source: string; selection: string }>()
  const [installHelp, setInstallHelp] = useState(false)
  const [installEvent, setInstallEvent] = useState<InstallEvent>()
  const [installed, setInstalled] = useState(installIsStandalone)
  const [offline, setOffline] = useState(!navigator.onLine)
  const [offlineReady, setOfflineReady] = useState(false)
  const [pwaError, setPwaError] = useState(false)
  const [actionProblem, setActionProblem] = useState('')
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    onOfflineReady: () => setOfflineReady(true),
    onRegisteredSW: (_url, registration) => {
      if (registration?.active) setOfflineReady(true)
    },
    onRegisterError: () => setPwaError(true),
  })

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const token = params.get('shared')
    if (!token) {
      if (params.has('share-error')) {
        setActionProblem('Couldn’t open the shared photos. Try up to 30 images totaling 64 MB, or choose them in Scan.')
        clearShareLink()
      }
      return
    }
    let alive = true
    void getSharedPhotos(token).then(value => { if (alive) setSharedPhotos(value) }).catch(() => {
      if (!alive) return
      setActionProblem('The shared photos couldn’t be opened. Share them again or choose them in Scan.')
      clearShareLink()
    })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    let alive = true
    void openLibrary().then(result => {
      if (!alive) return
      libraryRef.current = result.library
      storageAvailable.current = result.persistent
      setLibrary(result.library)
      setSelected([...result.library.notes].sort((a, b) => b.updatedAt - a.updatedAt)[0]?.id)
      setSaveState(result.persistent ? 'saved' : 'temporary')
      setProblem(result.error)
    })
    const connection = () => setOffline(!navigator.onLine)
    const prompt = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as InstallEvent)
    }
    const finishInstall = () => { setInstallEvent(undefined); setInstalled(true) }
    window.addEventListener('online', connection)
    window.addEventListener('offline', connection)
    window.addEventListener('beforeinstallprompt', prompt)
    window.addEventListener('appinstalled', finishInstall)
    return () => {
      alive = false
      window.removeEventListener('online', connection)
      window.removeEventListener('offline', connection)
      window.removeEventListener('beforeinstallprompt', prompt)
      window.removeEventListener('appinstalled', finishInstall)
    }
  }, [])

  useEffect(() => {
    const breakpoint = window.matchMedia(narrowScreen)
    const closeOnDesktop = () => { if (!breakpoint.matches) setDrawer(false) }
    breakpoint.addEventListener('change', closeOnDesktop)
    return () => breakpoint.removeEventListener('change', closeOnDesktop)
  }, [])

  useEffect(() => {
    if (!drawer) return
    navigationClose.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [drawer])

  useEffect(() => {
    function focusSearch(event: globalThis.KeyboardEvent) {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)
        || event.shiftKey || event.altKey || !started || drawer || document.querySelector('dialog[open]')) return
      event.preventDefault()
      setView(current => current === 'study' ? 'all' : current)
      if (window.matchMedia(narrowScreen).matches) {
        setMobileNote(false)
        setActiveBlock(null)
      }
      requestAnimationFrame(() => searchInput.current?.focus())
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [drawer, started])

  useEffect(() => {
    if (!scanConfirmation || scanTarget) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const frame = requestAnimationFrame(() => {
      document.querySelector('[data-block="' + scanConfirmation.block + '"]')?.scrollIntoView({
        block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth',
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [scanConfirmation, scanTarget])

  function commit(transform: (current: Library) => Library) {
    if (!libraryRef.current) return
    const value = transform(libraryRef.current)
    libraryRef.current = value
    setLibrary(value)
    if (!storageAvailable.current) { void pruneScans(value); return }
    const job = ++pendingSave.current
    setSaveState('saving')
    notebookWrite.current = saveLibrary(value)
    void notebookWrite.current.then(() => {
      if (job !== pendingSave.current) return
      setSaveState('saved')
      setProblem('')
      void pruneScans(value)
    }).catch(error => {
      if (job !== pendingSave.current) return
      setSaveState('error')
      setProblem(error instanceof Error && error.message.startsWith('Snapstack is open')
        ? error.message : 'Changes could not be saved. Keep this tab open and export a PDF to keep your work.')
    })
  }

  function updateNote(noteId: string, transform: (note: Note) => Partial<Note>) {
    commit(current => ({
      ...current,
      notes: current.notes.map(note => note.id === noteId ? { ...note, ...transform(note), updatedAt: Date.now() } : note),
    }))
  }

  function closeNavigation() {
    setDrawer(false)
    requestAnimationFrame(() => navigationToggle.current?.focus())
  }

  function handleNavigationKeys(event: KeyboardEvent<HTMLElement>) {
    if (!drawer || event.defaultPrevented) return
    if (event.key === 'Escape') {
      event.preventDefault()
      closeNavigation()
      return
    }
    if (event.key !== 'Tab') return
    const targets = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), summary')]
      .filter(element => element.getClientRects().length > 0)
    const first = targets[0]
    const last = targets.at(-1)
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  function launchNote(noteId: string) {
    if (!mobileNote && window.matchMedia(narrowScreen).matches) listScroll.current = window.scrollY
    setSelected(noteId)
    setActiveBlock(null)
    setMobileNote(true)
    window.scrollTo(0, 0)
  }

  function backToNotes() {
    setMobileNote(false)
    setActiveBlock(null)
    requestAnimationFrame(() => {
      window.scrollTo(0, listScroll.current)
      document.querySelector<HTMLElement>('.note-card[aria-current="true"]')?.focus({ preventScroll: true })
    })
  }

  function browse(next: View) {
    setView(next)
    setQuery('')
    if (drawer) closeNavigation()
    setMobileNote(false)
    listScroll.current = 0
    window.scrollTo(0, 0)
    setActiveBlock(null)
    setSelected(libraryRef.current?.notes.filter(note => next === 'all' || (next === 'pinned' ? note.pinned : note.subjectId === next))
      .sort((a, b) => b.updatedAt - a.updatedAt)[0]?.id)
  }

  function newNote() {
    const note = createNote([textBlock()])
    if (note) requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.note-title')?.focus())
  }

  function createNote(blocks: Block[], subject = view, title = '') {
    const subjectId = libraryRef.current?.subjects.find(item => item.id === subject)?.id || libraryRef.current?.subjects[0]?.id
    if (!subjectId) { editSubject('new'); return }
    const note: Note = { id: id(), subjectId, title, tags: [], pinned: view === 'pinned', updatedAt: Date.now(), blocks }
    commit(current => ({ ...current, notes: [note, ...current.notes] }))
    setQuery('')
    if (view === 'study' || (view !== 'pinned' && view !== subjectId)) setView('all')
    launchNote(note.id)
    return note
  }

  function editSubject(subject: Subject | 'new') {
    setSubjectName(subject === 'new' ? '' : subject.name)
    setSubjectColor(subject === 'new' ? colors[(libraryRef.current?.subjects.length ?? 0) % colors.length] : subject.color)
    setSubjectError('')
    setSubjectDialog(subject)
  }

  function saveSubject() {
    if (!subjectDialog || !libraryRef.current) return
    const name = subjectName.trim()
    if (!name) { setSubjectError('Enter a subject name.'); return }
    if (libraryRef.current.subjects.some(subject => subject.id !== (subjectDialog === 'new' ? '' : subjectDialog.id)
      && subject.name.toLowerCase() === name.toLowerCase())) { setSubjectError('A subject with this name already exists.'); return }
    const subject = { id: subjectDialog === 'new' ? id() : subjectDialog.id, color: subjectColor, name }
    commit(current => ({
      ...current,
      subjects: subjectDialog === 'new' ? [...current.subjects, subject] : current.subjects.map(item => item.id === subject.id ? subject : item),
    }))
    setSubjectDialog(undefined)
    if (subjectDialog === 'new') browse(subject.id)
  }

  function confirmSubjectDeletion(subject: Subject) {
    const alternatives = libraryRef.current?.subjects.filter(item => item.id !== subject.id) ?? []
    const destination = alternatives.find(item => item.id === 'general') ?? alternatives[0]
    setDeleteSubject({ subject, destination: destination?.id ?? '' })
  }

  function removeSubject() {
    if (!deleteSubject) return
    const { subject, destination } = deleteSubject
    commit(current => {
      const subjects = current.subjects.filter(item => item.id !== subject.id)
      const needsDestination = current.notes.some(note => note.subjectId === subject.id)
        || current.trash?.some(entry => entry.note.subjectId === subject.id)
      let target = subjects.find(item => item.id === destination) ?? subjects[0]
      if (needsDestination && !target) {
        target = { id: id(), name: subject.name.toLowerCase() === 'unfiled' ? 'General' : 'Unfiled', color: 'violet' }
        subjects.push(target)
      }
      const move = (note: Note): Note => target && note.subjectId === subject.id ? { ...note, subjectId: target.id } : note
      return {
        ...current,
        subjects,
        notes: current.notes.map(move),
        trash: current.trash?.map(entry => ({ ...entry, note: move(entry.note) })),
      }
    })
    setDeleteSubject(undefined)
    if (view === subject.id) browse('all')
  }

  function insertBlocks(noteId: string, after: string | null, blocks: Block[]) {
    updateNote(noteId, note => {
      const position = note.blocks.findIndex(block => block.id === after)
      const index = position < 0 ? note.blocks.length : position + 1
      return { blocks: [...note.blocks.slice(0, index), ...blocks, ...note.blocks.slice(index)] }
    })
  }

  function makeFlashcard(note: Note, block?: TextBlock) {
    const area = block ? document.querySelector<HTMLTextAreaElement>('[data-block="' + block.id + '"]') : null
    const selection = area?.value.slice(area.selectionStart, area.selectionEnd).trim() ?? ''
    setCardDraft({ note, source: block?.text.trim() ?? '', selection })
  }

  function saveCard(card: Flashcard) {
    commit(current => ({ ...current, cards: [...(current.cards ?? []), card] }))
    setCardDraft(undefined)
    const source = libraryRef.current?.notes.find(note => note.id === card.noteId)
    openStudy(source)
  }

  function openStudy(note?: Note) {
    setStudyFocus(note ? { note: note.id, subject: note.subjectId } : undefined)
    browse('study')
  }

  function addGeneratedCards(note: Note, ideas: CardIdea[]) {
    commit(current => {
      const cards = current.cards ?? []
      const seen = new Set(cards.filter(card => card.noteId === note.id).map(cardKey))
      const added = ideas.flatMap(idea => {
        const key = cardKey(idea)
        if (seen.has(key)) return []
        seen.add(key)
        return [{ ...idea, id: id(), noteId: note.id, dueAt: Date.now(), reviewedAt: 0, streak: 0 }]
      })
      return { ...current, cards: [...cards, ...added] }
    })
    setGenerator(undefined)
    openStudy(note)
  }

  async function importNotebook(file: File, studyPack = false) {
    if (!libraryRef.current) throw new Error('The notebook is still opening.')
    const saved = await restoreBackup(file, libraryRef.current, async snapshot => {
      if (storageAvailable.current) await saveLibrary(snapshot)
    }, studyPack ? 'snapstack-study-pack' : undefined)
    libraryRef.current = saved
    setLibrary(saved)
    if (storageAvailable.current) {
      setSaveState('saved')
      setProblem('')
    }
  }

  function openSummary(note: Note) {
    setNoteSummary({ note, points: summarizeBlocks(note.blocks) })
  }

  function addSummary() {
    if (!noteSummary?.points.length) return
    const heading: TextBlock = { ...textBlock('heading', 'Summary'), generated: 'summary' }
    const points: TextBlock[] = noteSummary.points.map(point => ({ ...textBlock('bullet', point), generated: 'summary' }))
    insertBlocks(noteSummary.note.id, null, [heading, ...points])
    setNoteSummary(undefined)
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    requestAnimationFrame(() => {
      document.querySelector('[data-block="' + heading.id + '"]')?.scrollIntoView({
        block: 'start', behavior: reduceMotion ? 'auto' : 'smooth',
      })
    })
  }

  function focusBlock(blockId: string, caret?: number, selectionEnd = caret) {
    setActiveBlock(blockId)
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLTextAreaElement>('[data-block="' + CSS.escape(blockId) + '"]')
      field?.focus()
      if (caret !== undefined) field?.setSelectionRange(caret, selectionEnd ?? caret)
    })
  }

  function continueBlock(noteId: string, block: TextBlock, start: number, end: number) {
    if (!block.text.trim()) {
      updateBlock(noteId, block.id, { style: 'text', checked: false })
      return
    }
    const heading = block.style === 'heading' || block.style === 'subheading'
    const next: TextBlock = {
      ...block, id: id(), text: block.text.slice(end), checked: false, num: undefined, generated: undefined,
      style: heading ? 'text' : block.style,
      ...(heading ? { size: undefined, bold: undefined } : {}),
    }
    updateNote(noteId, note => ({
      blocks: note.blocks.flatMap(item => item.id === block.id
        ? [{ ...block, text: block.text.slice(0, start) }, next]
        : [item]),
    }))
    focusBlock(next.id, 0)
  }

  function addText(noteId: string, style?: TextStyle) {
    const block = textBlock(style)
    insertBlocks(noteId, activeBlock, [block])
    focusBlock(block.id)
  }

  function updateBlock(noteId: string, blockId: string, patch: Partial<TextBlock>) {
    updateNote(noteId, note => ({ blocks: note.blocks.map(block => block.id === blockId && block.kind === 'text' ? { ...block, ...patch } : block) }))
  }

  function moveBlock(noteId: string, blockId: string, delta: number) {
    updateNote(noteId, note => {
      const index = note.blocks.findIndex(block => block.id === blockId)
      const target = index + delta
      if (index < 0 || target < 0 || target >= note.blocks.length) return {}
      const blocks = [...note.blocks]
      const [moving] = blocks.splice(index, 1)
      blocks.splice(target, 0, moving)
      return { blocks }
    })
  }

  function removeBlock(noteId: string, block: Block) {
    const source = libraryRef.current?.notes.find(note => note.id === noteId)
    const index = source?.blocks.findIndex(item => item.id === block.id) ?? -1
    if (index < 0) return
    if (block.kind === 'scan') retireScan(block.file)
    else setUndo({ kind: 'remove', note: noteId, block, index, next: source?.blocks[index + 1]?.id })
    setUndoMessage(undefined)
    updateNote(noteId, note => ({ blocks: note.blocks.filter(item => item.id !== block.id) }))
    if (activeBlock === block.id) setActiveBlock(null)
  }

  function undoNoteEdit() {
    if (!undo) return
    updateNote(undo.note, note => {
      if (undo.kind === 'remove') {
        if (note.blocks.some(block => block.id === undo.block.id)) return {}
        const next = note.blocks.findIndex(block => block.id === undo.next)
        const index = next >= 0 ? next : Math.min(undo.index, note.blocks.length)
        return { blocks: [...note.blocks.slice(0, index), undo.block, ...note.blocks.slice(index)] }
      }
      const inserted = new Set(undo.blocks)
      note.blocks.forEach(block => {
        if (inserted.has(block.id) && block.kind === 'scan') retireScan(block.file)
      })
      return { blocks: note.blocks.filter(block => !inserted.has(block.id)) }
    })
    setScanConfirmation(undefined)
    setUndoMessage({ note: undo.note, text: undo.kind === 'remove' ? 'Text block restored' : 'Scan removed' })
    setUndo(undefined)
    if (undo.kind === 'remove') focusBlock(undo.block.id)
    else if (activeBlock && undo.blocks.includes(activeBlock)) setActiveBlock(null)
  }

  function removeNote(note: Note) {
    commit(current => ({
      ...current,
      notes: current.notes.filter(item => item.id !== note.id),
      trash: [{ note, deletedAt: Date.now() }, ...(current.trash ?? [])],
    }))
    if (selected === note.id) { setSelected(undefined); setMobileNote(false) }
    setDeleteNote(undefined)
  }

  function restoreNote(noteId: string) {
    commit(current => {
      const entry = current.trash?.find(item => item.note.id === noteId)
      if (!entry) return current
      return {
        ...current,
        notes: [entry.note, ...current.notes],
        trash: current.trash?.filter(item => item.note.id !== noteId),
      }
    })
  }

  function permanentlyDeleteNote(noteId: string) {
    const entry = libraryRef.current?.trash?.find(item => item.note.id === noteId)
    if (!entry) return
    entry.note.blocks.forEach(block => { if (block.kind === 'scan') retireScan(block.file) })
    commit(current => ({
      ...current,
      trash: current.trash?.filter(item => item.note.id !== noteId),
      cards: current.cards?.filter(card => card.noteId !== noteId),
    }))
  }

  function dismissShare() {
    const share = sharedPhotos
    setSharedPhotos(undefined)
    clearShareLink()
    void share?.remove().catch(() => {})
  }

  async function acceptPhotos() {
    if (!sharedPhotos || scanDraft.current.current || scanDraft.status === 'loading' || acceptingShare) return
    if (!libraryRef.current?.subjects.length) { editSubject('new'); return }
    setAcceptingShare(true)
    const files = sharedPhotos.files
    try { await scanDraft.change({ id: id(), version: '', after: null, subject: view, stage: 'crop', files }) }
    catch { setActionProblem('The browser couldn’t save this scan draft. Keep this tab open while you scan.') }
    dismissShare()
    setScanConfirmation(undefined)
    setScanTarget({ after: null, mode: 'text' })
    setScanFiles(files)
    setAcceptingShare(false)
  }

  function closeScan() {
    setScanFiles(undefined)
    setScanTarget(undefined)
  }

  async function leaveScanDraft() {
    try { await scanDraft.lastWrite.current }
    catch { setActionProblem('The draft could not be saved on this device. Keep this tab open to resume it.') }
    closeScan()
  }

  function startScan(mode: ScanTarget['mode'], destination?: Note) {
    if (mode === 'text' && scanDraft.status === 'loading') return
    if (mode === 'text' && scanDraft.current.current) { resumeDraft(); return }
    if (!destination && !libraryRef.current?.subjects.length) { editSubject('new'); return }
    setScanConfirmation(undefined)
    setScanTarget({ note: destination?.id, after: destination ? activeBlock : null, mode })
  }

  function saveDraft(patch: Partial<ScanDraft> & Pick<ScanDraft, 'stage' | 'files'>) {
    if (!scanTarget) return
    const previous = scanDraft.current.current
    if (!patch.files.length) {
      if (previous) void scanDraft.change().catch(() => {})
      return
    }
    const value = previous ?? {
      id: id(), version: '', note: scanTarget.note, after: scanTarget.after,
      lecture: scanTarget.lecture, subject: view,
    }
    void scanDraft.change({ ...value, ...patch }).catch(() => {})
  }

  function resumeDraft() {
    const draft = scanDraft.current.current
    const current = libraryRef.current
    if (!draft || !current) return
    const alreadyAdded = current.notes.some(note => note.blocks.some(block => block.id === draft.id + ':0'))
    if (alreadyAdded) {
      if (saveState === 'saved') void scanDraft.change().catch(() => {})
      else setActionProblem('The scan is in your notebook. Keep this tab open until the notebook saves.')
      return
    }
    const destination = current.notes.find(note => note.id === draft.note)
    if (!destination && !current.subjects.length) { editSubject('new'); return }
    if (destination) {
      if (view !== 'all' && view !== destination.subjectId) setView('all')
      launchNote(destination.id)
    }
    setScanTarget({ note: destination?.id, after: destination ? draft.after : null, mode: 'text', lecture: draft.lecture })
    if (draft.stage !== 'collect') setScanFiles(draft.files)
  }

  async function insertScannedText(target: ScanTarget, pages: TextResult[]) {
    const draft = scanDraft.current.current
    const blocks = pages.flatMap(page => page.parts).map((part, position) => ({
      id: draft ? draft.id + ':' + position : id(), kind: 'text' as const, style: part.style, text: part.text,
      ...(part.style === 'check' ? { checked: Boolean(part.checked) } : {}),
      ...(part.style === 'numbered' && part.num ? { num: part.num } : {}),
    }))
    const last = blocks.at(-1)
    if (!last) return
    const lead = blocks[0]
    const asTitle = !target.note && blocks.length > 1 && lead.style === 'heading' && lead.text.trim().length > 0 && lead.text.length <= 80
    const noteId = target.note ?? createNote(asTitle ? blocks.slice(1) : blocks, draft?.subject, asTitle ? lead.text.trim() : '')?.id
    if (!noteId) return
    if (target.note) insertBlocks(noteId, target.after, blocks)
    const inserted = blocks.map(block => block.id)
    closeScan()
    setActiveBlock(last.id)
    setUndo({ kind: 'scan', note: noteId, blocks: inserted })
    setUndoMessage(undefined)
    setScanConfirmation({
      note: noteId,
      block: (asTitle ? blocks[1] : blocks[0]).id,
      message: pages.length === 1 ? 'Text added to note' : 'Text added from ' + pages.length + ' photos',
    })
    const saved = notebookWrite.current
    if (draft && storageAvailable.current && saved) {
      try {
        await saved
        if (scanDraft.current.current?.id === draft.id) await scanDraft.change()
      } catch { /* Keep the draft available if the note could not be saved. */ }
    }
  }

  async function editScan(noteId: string, scan: ScanBlock, replace: boolean) {
    setActionProblem('')
    if (replace) { setScanTarget({ note: noteId, after: null, mode: 'picture', replace: scan }); return }
    try {
      const blob = await readScan(scan.file)
      setScanTarget({ note: noteId, after: null, mode: 'picture', replace: scan })
      setScanFiles([new File([blob], (scan.name || 'Scanned page') + '.jpg', { type: blob.type })])
    } catch {
      setActionProblem('The scanned page could not be opened.')
    }
  }

  async function attachScan(blob: Blob, name: string) {
    if (!scanTarget) return
    const file = id() + '.jpg'
    await saveScan(file, blob)
    const block: ScanBlock = { id: scanTarget.replace?.id ?? id(), kind: 'scan', name, file }
    if (scanTarget.replace && scanTarget.note) {
      retireScan(scanTarget.replace.file)
      updateNote(scanTarget.note, current => ({ blocks: current.blocks.map(item => item.id === block.id ? block : item) }))
    } else {
      const noteId = scanTarget.note ?? createNote([block])?.id
      if (!noteId) { retireScan(file); return }
      if (scanTarget.note) insertBlocks(noteId, scanTarget.after, [block])
      const inserted = [...(scanTarget.inserted ?? []), block.id]
      setScanTarget({ ...scanTarget, note: noteId, after: block.id, inserted })
      setUndo({ kind: 'scan', note: noteId, blocks: inserted })
      setUndoMessage(undefined)
    }
    setActiveBlock(block.id)
  }

  async function install() {
    if (!installEvent) { setInstallHelp(true); return }
    try {
      await installEvent.prompt()
      const choice = await installEvent.userChoice
      if (choice.outcome === 'accepted') setInstalled(true)
    } catch {
      setInstallHelp(true)
    } finally {
      setInstallEvent(undefined)
    }
  }

  const subjects = library?.subjects ?? []
  const deleteAlternatives = deleteSubject ? subjects.filter(subject => subject.id !== deleteSubject.subject.id) : []
  const affectedNotes = deleteSubject && library
    ? [...library.notes, ...(library.trash ?? []).map(entry => entry.note)].filter(note => note.subjectId === deleteSubject.subject.id).length
    : 0
  const activeSubject = subjects.find(subject => subject.id === view)
  const inStudy = view === 'study'
  const section = activeSubject?.name ?? (view === 'pinned' ? 'Pinned notes' : 'All notes')
  const cleanQuery = query.trim()
  const viewNotes = (library?.notes ?? []).filter(note => view === 'all' || (view === 'pinned' ? note.pinned : note.subjectId === view))
  const notes = viewNotes.filter(note => !cleanQuery
    || [titleOf(note), ...note.tags, ...note.blocks.flatMap(block => block.kind === 'text' ? [block.text] : [])]
      .some(text => findText(text, cleanQuery)))
    .sort((a, b) => sort === 'title' ? titleOf(a).localeCompare(titleOf(b)) : b.updatedAt - a.updatedAt)
  const note = viewNotes.find(item => item.id === selected) ?? (!mobileNote ? notes[0] : undefined)
  const saveShort = { loading: 'Opening…', saving: 'Saving…', saved: 'Saved', temporary: 'Temporary', error: 'Not saved' }[saveState]
  const saveLabel = { loading: 'Opening notebook…', saving: 'Saving…', saved: 'Saved on this device', temporary: 'Temporary session', error: 'Changes not saved' }[saveState]

  if (!started) return <>
    {introDone ? <Welcome onStart={startNotebook} onOpen={openInfo} /> : <StartupIntro onFinish={finishIntro} />}
    {info && <InfoDialog page={info} onClose={closeInfo} />}
  </>

  return <div className={'app-shell' + (mobileNote && note ? ' showing-note' : '')}>
    {!introDone && <StartupIntro onFinish={finishIntro} />}
    <div className={'drawer-backdrop' + (drawer ? ' backdrop-open' : '')} aria-hidden="true" onClick={closeNavigation} />
    <aside id="notebook-navigation" className={'sidebar' + (drawer ? ' drawer-open' : '')} aria-label="Notebook navigation"
      role={drawer ? 'dialog' : undefined} aria-modal={drawer || undefined} onKeyDown={handleNavigationKeys}>
      <div className="sidebar-header">
        <button className="brand" aria-label="Snapstack home" onClick={() => browse('all')}><img src={asset('icon.svg')} alt="" /><span>Snapstack</span></button>
        <button ref={navigationClose} className="icon-button drawer-close" aria-label="Close navigation" onClick={closeNavigation}><X size={21} /></button>
      </div>
      <div className="sidebar-content">
        <nav className="main-nav" aria-label="Workspace">
          <button className={view === 'all' ? 'nav-active' : ''} aria-current={view === 'all' ? 'page' : undefined} onClick={() => browse('all')}><LibraryBig size={18} /> All notes</button>
          <button className={inStudy ? 'nav-active' : ''} aria-current={inStudy ? 'page' : undefined} onClick={() => openStudy()}><BookOpenCheck size={18} /> Study</button>
          <button className={view === 'pinned' ? 'nav-active' : ''} aria-current={view === 'pinned' ? 'page' : undefined} onClick={() => browse('pinned')}><Pin size={18} /> Pinned</button>
        </nav>
        <div className="sidebar-heading subject-heading"><span>Subjects</span><button className="icon-button" title="Add subject" aria-label="Add subject" onClick={() => editSubject('new')}><Plus size={17} /></button></div>
        <nav className="subject-nav" aria-label="Subjects">{subjects.map(subject => <div key={subject.id} className={'nav-subject subject-' + subject.color + (view === subject.id ? ' nav-active' : '')}>
          <button aria-current={view === subject.id ? 'page' : undefined} onClick={() => browse(subject.id)}><span className="subject-dot" />{subject.name}</button>
          <Menu label={subject.name + ' options'}>
            <button onClick={() => editSubject(subject)}>Edit subject</button>
            <button className="danger-text" onClick={() => confirmSubjectDeletion(subject)}><Trash2 size={15} /> Delete subject</button>
          </Menu>
        </div>)}</nav>
      </div>
      <div className="sidebar-footer">
        <InfoLinks onOpen={openInfo} />
        <nav className="main-nav secondary-nav" aria-label="Notebook management">
          <button disabled={!library} onClick={() => setFeaturePanel('backup')}><Archive size={16} /> Backup</button>
          <button disabled={!library} onClick={() => setFeaturePanel('trash')}><Trash2 size={16} /> Recently deleted</button>
          <button onClick={() => setSettingsOpen(true)}><SettingsIcon size={16} /> Settings</button>
        </nav>
        {!installed && <button className="install-button" onClick={() => void install()}>
          <span className="install-icon"><Smartphone size={17} /></span>
          <span>Install Snapstack</span>
        </button>}
        <div className={'device-state' + (offlineReady || offline ? ' device-ready' : '')}>{offline ? <CloudOff size={15} /> : <HardDrive size={15} />}<span>{offline ? 'Working offline' : offlineReady ? 'Ready offline' : 'Device-only workspace'}</span></div>
      </div>
    </aside>
    <main className="workspace" inert={drawer || undefined}>
      <header className="topbar">
        <div className="topbar-location">
          <button ref={navigationToggle} className="icon-button mobile-menu" aria-label="Open navigation" aria-expanded={drawer}
            aria-controls="notebook-navigation" onClick={() => setDrawer(true)}><MenuIcon size={22} /></button>
          <button className="icon-button mobile-back" aria-label="Back to notes" onClick={backToNotes}><ChevronLeft size={20} /> Notes</button>
          <BookOpen size={17} className="breadcrumb-icon" /><span className="desktop-location">{inStudy ? 'Study' : 'Notebook'}</span><span className="mobile-location">{inStudy ? 'Study' : 'Snapstack'}</span>
        </div>
        <div className="topbar-actions">
          <div className={'editor-status save-' + saveState} role="status" title={saveLabel}>
            {saveState === 'saved' ? <Check size={15} />
              : saveState === 'saving' ? <LoaderCircle size={15} className="save-spinner" />
              : <HardDrive size={14} />}<span className="status-long">{saveLabel}</span><span className="status-short">{saveShort}</span>
          </div>
          {!inStudy && <button className="button secondary export-action" aria-label="Export PDF" onClick={() => setExportOpen(true)} disabled={!library?.notes.length}><Download size={16} /><span>Export<span className="export-pdf-word"> PDF</span></span></button>}
        </div>
      </header>
      {(problem || actionProblem || pwaError || needRefresh) && <div className="notice" role="status">
        <span>{problem || actionProblem || (pwaError ? 'Offline setup was unavailable. You can still use Snapstack while connected.' : 'A Snapstack update is available.')}</span>
        {needRefresh && saveState !== 'saving' && <button onClick={() => void updateServiceWorker(true)}>Update</button>}
        {actionProblem && <button className="icon-button" aria-label="Dismiss message" onClick={() => setActionProblem('')}><X size={16} /></button>}
      </div>}
      {inStudy ? library && <Study key={studyFocus?.note ?? 'study'} initialNote={studyFocus?.note} initialSubject={studyFocus?.subject}
        cards={library.cards ?? []} notes={library.notes} subjects={subjects}
        onUpdate={card => commit(current => ({ ...current, cards: current.cards?.map(item => item.id === card.id ? card : item) }))}
        onRemove={cardId => commit(current => ({ ...current, cards: current.cards?.filter(card => card.id !== cardId) }))}
        onGenerate={(note, subject) => setGenerator({ note, subject })} /> : <div className="notebook-layout">
        <section className="notes-panel" aria-label="Notes list">
          <header className="notes-heading">
            <h1>{section}</h1>
            <Menu label="Notebook tools" trigger={<>More <ChevronDown size={14} /></>}>
              <button type="button" disabled={!library} onClick={() => setTemplatesOpen(true)}><NotebookPen size={16} /> Templates</button>
              <button type="button" disabled={!library} onClick={() => setFeaturePanel('packs')}><PackageOpen size={16} /> Study packs</button>
            </Menu>
          </header>
          <div className="notes-create">
            <button className="button primary new-note-action" onClick={newNote} disabled={!library}><Plus size={17} /> New note</button>
            <button className="button secondary" aria-label={scanDraft.draft ? 'Resume scan draft' : 'Scan to new note'} onClick={() => startScan('text')} disabled={!library || scanDraft.status === 'loading'}><ScanLine size={17} /> {scanDraft.draft ? 'Resume scan' : 'Scan'}</button>
          </div>
          {sharedPhotos && !scanTarget && <section className="shared-photos-card" aria-label="Shared photos">
            <div><strong>{sharedPhotos.files.length} {sharedPhotos.files.length === 1 ? 'shared photo' : 'shared photos'}</strong>
              <p>{scanDraft.draft ? 'Finish or discard your current draft to scan these photos.' : 'Crop and scan into a new note.'}</p>
            </div>
            <div className="button-row">
              <button className="button primary" disabled={acceptingShare || !library || !!scanDraft.draft || scanDraft.status === 'loading'}
                onClick={() => void acceptPhotos()}>Open shared photos</button>
              <button className="button secondary" disabled={acceptingShare} onClick={dismissShare}>Dismiss share</button>
            </div>
          </section>}
          {scanDraft.draft && !scanTarget && <DraftCard draft={scanDraft.draft} failed={scanDraft.status === 'error'}
            note={library?.notes.find(note => note.id === scanDraft.draft?.note)?.title}
            onResume={resumeDraft} onDiscard={() => setDiscardDraft(true)} />}
          <div className="search-field">
            <Search size={17} aria-hidden="true" />
            <input ref={searchInput} type="search" value={query} onChange={event => setQuery(event.target.value)}
              onKeyDown={event => { if (event.key === 'Escape') setQuery('') }}
              placeholder="Search notes…" aria-label="Search notes" aria-keyshortcuts="Control+K Meta+K" />
            {query && <button className="icon-button search-clear" aria-label="Clear search" onClick={() => { setQuery(''); searchInput.current?.focus() }}><X size={15} /></button>}
          </div>
          <div className="notes-panel-heading">
            <span role="status">{library && `${notes.length} ${cleanQuery ? (notes.length === 1 ? 'result' : 'results') : (notes.length === 1 ? 'note' : 'notes')}`}</span>
            <Select compact className="sort-field" label="Sort notes" value={sort} onChange={setSort}
              options={[{ value: 'recent', label: 'Most recent' }, { value: 'title', label: 'Title (A–Z)' }]} />
          </div>
          <div className="note-cards">
            {notes.map(item => {
              const subject = subjects.find(entry => entry.id === item.subjectId)
              const match = item.blocks.flatMap(block => {
                if (block.kind !== 'text') return []
                const position = findText(block.text, cleanQuery)
                return position ? [{ block: block.id, ...position, snippet: matchSnippet(block.text, position) }] : []
              })[0]
              return <button key={item.id} onClick={() => {
                launchNote(item.id)
                if (match) focusBlock(match.block, match.start, match.end)
              }} aria-current={note?.id === item.id ? 'true' : undefined}
                className={'note-card' + (note?.id === item.id ? ' note-selected' : '')}>
                <span className="card-top"><strong>{titleOf(item)}</strong>{item.pinned && <Pin size={13} className="card-pin" />}</span>
                <span className="card-excerpt">{match ? <>{match.snippet.before}<mark>{match.snippet.match}</mark>{match.snippet.after}</> : excerpt(item)}</span>
                <span className="card-bottom"><span className={'card-subject subject-' + (subject?.color ?? 'violet')}><span className="subject-dot" />{subject?.name ?? 'General'}</span>
                  <time className="card-date" dateTime={new Date(item.updatedAt).toISOString()}>{shortDate(item.updatedAt)}</time></span>
              </button>
            })}
            {!notes.length && <div className="list-empty">
              <strong>{library ? (cleanQuery ? 'No matching notes' : view === 'pinned' ? 'No pinned notes yet' : 'No notes here yet') : 'Opening your notebook…'}</strong>
              {library && (cleanQuery
                ? <p>Try a different title, tag, or keyword.</p>
                : <p>{view === 'pinned' ? 'Pin a note from its editor to find it here.' : 'Create a note or scan a page to get started.'}</p>)}
            </div>}
          </div>
        </section>
        <div className="editor-column">
          {scanDraft.draft && !scanTarget && <div className="editor-scan-draft">
            <DraftCard draft={scanDraft.draft} failed={scanDraft.status === 'error'}
              note={library?.notes.find(note => note.id === scanDraft.draft?.note)?.title}
              onResume={resumeDraft} onDiscard={() => setDiscardDraft(true)} />
          </div>}
          {note ? <Editor key={note.id} note={note} subjects={subjects} active={activeBlock} onFocus={setActiveBlock}
            onChange={patch => updateNote(note.id, () => patch)} onBlock={(blockId, patch) => updateBlock(note.id, blockId, patch)}
            onContinue={(block, start, end) => continueBlock(note.id, block, start, end)}
            onAdd={style => addText(note.id, style)} onStyle={style => {
              const block = note.blocks.find(item => item.id === activeBlock)
              if (block?.kind === 'text') { updateBlock(note.id, block.id, { style }); focusBlock(block.id) }
              else addText(note.id, style)
            }} onMove={(blockId, delta) => moveBlock(note.id, blockId, delta)} onRemove={block => removeBlock(note.id, block)}
            onScan={() => startScan('text', note)} onPictures={() => startScan('picture', note)} onScanEdit={(scan, replace) => void editScan(note.id, scan, replace)} onOcr={scan => setOcr({ note: note.id, scan })}
            onGenerateCards={() => setGenerator({ note: note.id, subject: note.subjectId })} onFlashcard={block => makeFlashcard(note, block)} onSummarize={() => openSummary(note)} onExport={() => setExportOpen(true)} onDelete={() => setDeleteNote(note)}
            onFind={(block, start, end) => focusBlock(block, start, end)}
            undoLabel={undo?.note === note.id ? (undo.kind === 'remove' ? 'Text block removed' : 'Scan added') : undefined}
            undoMessage={undoMessage?.note === note.id ? undoMessage.text : ''} onUndo={undoNoteEdit}
            scanMessage={scanConfirmation?.note === note.id ? scanConfirmation.message : undefined} /> :
            <div className="editor-panel empty-editor"><FileText size={30} strokeWidth={1.5} /><h2>{cleanQuery ? 'No matching notes' : 'No note selected'}</h2>
              {!cleanQuery && <p className="help">Choose a note, write a new one, or scan a page.</p>}</div>}
        </div>
      </div>}
      <nav className="mobile-tabs" aria-label="Quick navigation">
        <button type="button" aria-current={!inStudy ? 'page' : undefined} onClick={() => browse('all')}><LibraryBig size={19} /> Notes</button>
        <button type="button" aria-current={inStudy ? 'page' : undefined} onClick={() => { if (!inStudy) openStudy() }}><BookOpenCheck size={19} /> Study</button>
        <button type="button" onClick={() => setSettingsOpen(true)}><SettingsIcon size={19} /> Settings</button>
      </nav>
    </main>
    {subjectDialog && <Modal title={subjectDialog === 'new' ? 'New subject' : 'Edit subject'} onClose={() => setSubjectDialog(undefined)}>
      <form onSubmit={event => { event.preventDefault(); saveSubject() }}>
        <div className="modal-body">
          <label className="field">Subject name<input autoFocus maxLength={40} value={subjectName} onChange={event => setSubjectName(event.target.value)} placeholder="e.g. Earth Science" /></label>
          <fieldset className="color-field"><legend>Color</legend>
            {colors.map(color => <button key={color} type="button" className={'color-choice subject-' + color} aria-label={color}
              aria-pressed={subjectColor === color} onClick={() => setSubjectColor(color)}>{subjectColor === color && <Check size={15} />}</button>)}
          </fieldset>
          {subjectError && <p className="error-message" role="alert">{subjectError}</p>}
        </div>
        <div className="modal-footer"><button type="button" className="button secondary" onClick={() => setSubjectDialog(undefined)}>Cancel</button>
          <button type="submit" className="button primary">{subjectDialog === 'new' ? 'Create subject' : 'Save changes'}</button></div>
      </form>
    </Modal>}
    {deleteSubject && <Modal title="Delete subject?" onClose={() => setDeleteSubject(undefined)}>
      <div className="modal-body feature-fields">
        <p className="help">Remove <strong>{deleteSubject.subject.name}</strong> from your subjects?</p>
        {affectedNotes > 0 && <>
          <p className="help">{affectedNotes === 1 ? 'Its note and attachments will be kept.' : 'Its ' + affectedNotes + ' notes and their attachments will be kept.'}</p>
          {deleteAlternatives.length > 0 ? <div className="field">Move notes to
            <Select label="Move notes to" value={deleteSubject.destination} onChange={value => setDeleteSubject({ ...deleteSubject, destination: value })}
              options={deleteAlternatives.map(subject => ({ value: subject.id, label: subject.name, dot: subjectHex[subject.color] }))} />
          </div> : <p className="help">They will move to a new subject named <strong>{deleteSubject.subject.name.toLowerCase() === 'unfiled' ? 'General' : 'Unfiled'}</strong>.</p>}
        </>}
      </div>
      <footer className="modal-footer">
        <button type="button" className="button secondary" onClick={() => setDeleteSubject(undefined)}>Cancel</button>
        <button type="button" className="button danger" onClick={removeSubject}>Delete subject</button>
      </footer>
    </Modal>}
    {deleteNote && <Modal title="Delete note?" onClose={() => setDeleteNote(undefined)}>
      <div className="modal-body"><p className="help">“{titleOf(deleteNote)}” and its scanned pages will move to Recently deleted.</p></div>
      <div className="modal-footer"><button className="button secondary" onClick={() => setDeleteNote(undefined)}>Cancel</button>
        <button className="button danger" onClick={() => removeNote(deleteNote)}>Delete note</button></div>
    </Modal>}
    {discardDraft && <Modal title="Discard scan draft?" onClose={() => setDiscardDraft(false)}>
      <div className="modal-body"><p className="help">This removes the draft photos, crops, and text edits from this device.</p></div>
      <footer className="modal-footer">
        <button className="button secondary" onClick={() => setDiscardDraft(false)}>Keep draft</button>
        <button className="button danger" onClick={() => { setDiscardDraft(false); void scanDraft.change().catch(() => {}) }}>Discard draft</button>
      </footer>
    </Modal>}
    {scanTarget && !scanFiles && (scanTarget.lecture
      ? <LecturePicker initialFiles={scanDraft.draft?.files} onChange={files => saveDraft({ stage: 'collect', files })}
          onClose={() => void leaveScanDraft()} onFiles={files => { saveDraft({ stage: 'crop', files }); setScanFiles(files) }} />
      : <ScanPicker onClose={closeScan} onFiles={(files, review) => {
          if (scanTarget.mode === 'text') saveDraft({ stage: 'crop', files, autoAdd: !review })
          setScanFiles(files)
        }} single={Boolean(scanTarget.replace)} toText={scanTarget.mode === 'text'} newNote={!scanTarget.note}
          onLecture={scanTarget.mode === 'text' ? () => setScanTarget({ ...scanTarget, lecture: true }) : undefined} />)}
    {scanTarget?.mode === 'text' && scanFiles && scanDraft.draft?.stage === 'crop' && <Scanner files={scanFiles}
      closeLabel="Save draft & exit" crop={scanDraft.draft.crop} onCrop={crop => saveDraft({ stage: 'crop', files: scanFiles, crop })}
      onClose={() => void leaveScanDraft()} onPrepared={files => { saveDraft({ stage: 'read', files, crop: undefined }); setScanFiles(files) }} />}
    {scanTarget?.mode === 'text' && scanFiles && (scanDraft.draft?.stage === 'read' || scanDraft.draft?.stage === 'review') &&
      <ScanToText files={scanFiles} autoAdd={scanDraft.draft.autoAdd} initial={scanDraft.draft.text} newNote={!scanTarget.note} lecture={scanTarget.lecture}
        onReview={(files, text) => saveDraft({ stage: 'review', files, text })}
        onClose={() => void leaveScanDraft()} onInsert={pages => void insertScannedText(scanTarget, pages)} />}
    {scanTarget?.mode === 'picture' && scanFiles &&
      <Scanner files={scanFiles} onPage={attachScan} onClose={closeScan} replacing={Boolean(scanTarget.replace)} />}
    {ocr && <Ocr scan={ocr.scan} onClose={() => setOcr(undefined)} onInsert={parts => {
      const blocks = parts.map(part => textBlock(part.style, part.text))
      insertBlocks(ocr.note, ocr.scan.id, blocks)
      setOcr(undefined)
      if (blocks[0]) focusBlock(blocks[0].id)
    }} />}
    {cardDraft && <FlashcardEditor {...cardDraft} onSave={saveCard} onClose={() => setCardDraft(undefined)} />}
    {generator && library && <AutoCards notes={library.notes} subjects={subjects} cards={library.cards ?? []}
      initialNote={generator.note} initialSubject={generator.subject} onAdd={addGeneratedCards} onClose={() => setGenerator(undefined)} />}
    {featurePanel === 'trash' && library && <Trash entries={library.trash ?? []} onRestore={restoreNote}
      onRemove={permanentlyDeleteNote} onClose={() => setFeaturePanel(undefined)} />}
    {templatesOpen && <Templates onClose={() => setTemplatesOpen(false)} onCreate={(title, sections) => {
      setTemplatesOpen(false)
      createNote(sections.flatMap(section => [textBlock('heading', section), textBlock()]), view, title)
    }} />}
    {featurePanel === 'packs' && library && <StudyPacks library={library} current={note}
      onImport={file => importNotebook(file, true)} onClose={() => setFeaturePanel(undefined)} />}
    {featurePanel === 'backup' && library && <BackupDialog library={library} onImport={importNotebook} onClose={() => setFeaturePanel(undefined)} />}
    {noteSummary && <NoteSummary noteTitle={titleOf(noteSummary.note)} points={noteSummary.points} onAdd={addSummary} onClose={() => setNoteSummary(undefined)} />}
    {exportOpen && library && <Export notes={library.notes} subjects={subjects} cards={library.cards ?? []} current={note} onClose={() => setExportOpen(false)} />}
    {settingsOpen && <SettingsDialog counts={{ notes: library?.notes.length ?? 0, subjects: subjects.length, cards: library?.cards?.length ?? 0 }}
      offline={offline} offlineReady={offlineReady} installed={installed} canInstall={Boolean(installEvent)} updateReady={needRefresh}
      onInstall={() => void install()} onUpdate={() => void updateServiceWorker(true)}
      onBackup={() => { setSettingsOpen(false); setFeaturePanel('backup') }} onTrash={() => { setSettingsOpen(false); setFeaturePanel('trash') }}
      onInfo={page => setInfo(page)} onShortcuts={() => setInfo('shortcuts')} onClose={() => setSettingsOpen(false)} />}
    {info && <InfoDialog page={info} onClose={closeInfo} />}
    {installHelp && <Modal title="Install Snapstack" onClose={() => setInstallHelp(false)}>
      <div className="modal-body install-help"><CircleHelp size={23} /><div><p>On iPhone or iPad, open Snapstack in Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.</p>
        <p>On supported desktop and Android browsers, look for <strong>Install</strong> in the browser menu or address bar.</p>
        {import.meta.env.DEV && <p>For local install and offline testing, run the production build and open the preview URL.</p>}</div></div>
      <div className="modal-footer"><button className="button primary" onClick={() => setInstallHelp(false)}><Sparkles size={16} /> Done</button></div>
    </Modal>}
  </div>
}













