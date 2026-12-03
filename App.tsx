import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { BookOpen, Check, ChevronDown, ChevronLeft, CircleHelp, CloudOff, Download, FileText, HardDrive, LibraryBig, LoaderCircle, Menu as MenuIcon, Pin, Plus, ScanLine, Search, Smartphone, Sparkles, X } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Editor, Menu } from './Editor'
import { Export } from './Export'
import { Ocr } from './Ocr'
import { Scanner, ScanPicker } from './Scanner'
import { ScanToText } from './ScanToText'
import { NoteSummary } from './NoteSummary'
import { colors, excerpt, id, shortDate, textBlock, titleOf, type Block, type Library, type Note, type ScanBlock, type Subject, type TextBlock, type TextStyle } from './model'
import { openLibrary, pruneScans, readScan, retireScan, saveLibrary, saveScan } from './storage'
import { asset, Modal } from './ui'
import { summarizeBlocks } from './summary'
import type { TextResult } from './recognize'

type View = 'all' | 'pinned' | string
type ScanTarget = { note: string; after: string | null; mode: 'text' | 'picture'; replace?: ScanBlock }
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
type SaveState = 'loading' | 'saved' | 'saving' | 'temporary' | 'error'

const narrowScreen = '(max-width: 780px)'

function installIsStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
}

export function App() {
  const libraryRef = useRef<Library | null>(null)
  const storageAvailable = useRef(false)
  const pendingSave = useRef(0)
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
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('recent')
  const [mobileNote, setMobileNote] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [subjectDialog, setSubjectDialog] = useState<Subject | 'new'>()
  const [subjectName, setSubjectName] = useState('')
  const [subjectColor, setSubjectColor] = useState<Subject['color']>('violet')
  const [subjectError, setSubjectError] = useState('')
  const [deleteNote, setDeleteNote] = useState<Note>()
  const [scanTarget, setScanTarget] = useState<ScanTarget>()
  const [scanFiles, setScanFiles] = useState<File[]>()
  const [scanConfirmation, setScanConfirmation] = useState<{ note: string; block: string; message: string }>()
  const [ocr, setOcr] = useState<{ note: string; scan: ScanBlock }>()
  const [exportOpen, setExportOpen] = useState(false)
  const [noteSummary, setNoteSummary] = useState<{ note: Note; points: string[] }>()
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
        || event.shiftKey || event.altKey || drawer || document.querySelector('dialog[open]')) return
      event.preventDefault()
      if (window.matchMedia(narrowScreen).matches) {
        setMobileNote(false)
        setActiveBlock(null)
      }
      requestAnimationFrame(() => searchInput.current?.focus())
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [drawer])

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
    void saveLibrary(value).then(() => {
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
    const subjectId = libraryRef.current?.subjects.find(subject => subject.id === view)?.id || libraryRef.current?.subjects[0]?.id
    if (!subjectId) { editSubject('new'); return }
    const note: Note = { id: id(), subjectId, title: '', tags: [], pinned: view === 'pinned', updatedAt: Date.now(), blocks: [textBlock()] }
    commit(current => ({ ...current, notes: [note, ...current.notes] }))
    setQuery('')
    launchNote(note.id)
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.note-title')?.focus())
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

  function insertBlocks(noteId: string, after: string | null, blocks: Block[]) {
    updateNote(noteId, note => {
      const position = note.blocks.findIndex(block => block.id === after)
      const index = position < 0 ? note.blocks.length : position + 1
      return { blocks: [...note.blocks.slice(0, index), ...blocks, ...note.blocks.slice(index)] }
    })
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

  function focusBlock(blockId: string, caret?: number) {
    setActiveBlock(blockId)
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLTextAreaElement>('[data-block="' + blockId + '"]')
      field?.focus()
      if (caret !== undefined) field?.setSelectionRange(caret, caret)
    })
  }

  function continueBlock(noteId: string, block: TextBlock, start: number, end: number) {
    if (!block.text.trim()) {
      updateBlock(noteId, block.id, { style: 'text', checked: false })
      return
    }
    const next = textBlock(block.style === 'heading' ? 'text' : block.style, block.text.slice(end))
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
    if (block.kind === 'scan') retireScan(block.file)
    updateNote(noteId, note => ({ blocks: note.blocks.filter(item => item.id !== block.id) }))
    if (activeBlock === block.id) setActiveBlock(null)
  }

  function removeNote(note: Note) {
    note.blocks.forEach(block => { if (block.kind === 'scan') retireScan(block.file) })
    commit(current => ({ ...current, notes: current.notes.filter(item => item.id !== note.id) }))
    if (selected === note.id) { setSelected(undefined); setMobileNote(false) }
    setDeleteNote(undefined)
  }

  function closeScan() {
    setScanFiles(undefined)
    setScanTarget(undefined)
  }

  function startScan(mode: ScanTarget['mode']) {
    setScanConfirmation(undefined)
    const target = note ?? newNote()
    if (target) {
      if (!mobileNote) {
        launchNote(target.id)
      }
      setScanTarget({ note: target.id, after: note ? activeBlock : null, mode })
    }
  }

  function insertScannedText(target: ScanTarget, pages: TextResult[]) {
    const blocks = pages.flatMap(page => page.parts.map(part => textBlock(part.style, part.text)))
    const last = blocks.at(-1)
    if (!last) return
    insertBlocks(target.note, target.after, blocks)
    setScanTarget(current => current ? { ...current, after: last.id } : current)
    setActiveBlock(last.id)
    setScanConfirmation({
      note: target.note,
      block: blocks[0].id,
      message: pages.length === 1 ? 'Text added to note' : 'Text added from ' + pages.length + ' photos',
    })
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
    if (scanTarget.replace) {
      retireScan(scanTarget.replace.file)
      updateNote(scanTarget.note, current => ({ blocks: current.blocks.map(item => item.id === block.id ? block : item) }))
    } else {
      insertBlocks(scanTarget.note, scanTarget.after, [block])
      setScanTarget({ ...scanTarget, after: block.id })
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
  const activeSubject = subjects.find(subject => subject.id === view)
  const section = activeSubject?.name ?? (view === 'pinned' ? 'Pinned notes' : 'All notes')
  const cleanQuery = query.toLowerCase().trim()
  const viewNotes = (library?.notes ?? []).filter(note => view === 'all' || (view === 'pinned' ? note.pinned : note.subjectId === view))
  const notes = viewNotes.filter(note => !cleanQuery
    || [titleOf(note), ...note.tags, ...note.blocks.flatMap(block => block.kind === 'text' ? [block.text] : [])]
      .some(text => text.toLowerCase().includes(cleanQuery)))
    .sort((a, b) => sort === 'title' ? titleOf(a).localeCompare(titleOf(b)) : b.updatedAt - a.updatedAt)
  const note = viewNotes.find(item => item.id === selected) ?? (!mobileNote ? notes[0] : undefined)
  const saveLabel = { loading: 'Opening notebook…', saving: 'Saving…', saved: 'Saved on this device', temporary: 'Temporary session', error: 'Changes not saved' }[saveState]

  return <div className={'app-shell' + (mobileNote && note ? ' showing-note' : '')}>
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
          <button className={view === 'pinned' ? 'nav-active' : ''} aria-current={view === 'pinned' ? 'page' : undefined} onClick={() => browse('pinned')}><Pin size={18} /> Pinned</button>
        </nav>
        <div className="sidebar-heading subject-heading"><span>Subjects</span><button className="icon-button" title="Add subject" aria-label="Add subject" onClick={() => editSubject('new')}><Plus size={17} /></button></div>
        <nav className="subject-nav" aria-label="Subjects">{subjects.map(subject => <div key={subject.id} className={'nav-subject subject-' + subject.color + (view === subject.id ? ' nav-active' : '')}>
          <button aria-current={view === subject.id ? 'page' : undefined} onClick={() => browse(subject.id)}><span className="subject-dot" />{subject.name}</button>
          <Menu label={subject.name + ' options'}><button onClick={() => editSubject(subject)}>Edit subject</button></Menu>
        </div>)}</nav>
      </div>
      <div className="sidebar-footer">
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
          <button className="icon-button mobile-back" aria-label="Back to notes" onClick={backToNotes}><ChevronLeft size={22} /></button>
          <BookOpen size={17} className="breadcrumb-icon" /><span className="desktop-location">Notebook</span><span className="mobile-location">{mobileNote && note ? 'Notes' : 'Snapstack'}</span>
        </div>
        <div className="topbar-actions">
          <div className={'editor-status save-' + saveState} role="status" title={saveLabel}>
            {saveState === 'saved' ? <Check size={15} />
              : saveState === 'saving' ? <LoaderCircle size={15} className="save-spinner" />
              : <HardDrive size={14} />}<span>{saveLabel}</span>
          </div>
          <button className="button secondary export-action" aria-label="Export PDF" onClick={() => setExportOpen(true)} disabled={!library?.notes.length}><Download size={16} /><span>Export PDF</span></button>
          <button className="button primary new-note-action" onClick={newNote} disabled={!library}><Plus size={18} /><span>New note</span></button>
        </div>
      </header>
      {(problem || actionProblem || pwaError || needRefresh) && <div className="notice" role="status">
        <span>{problem || actionProblem || (pwaError ? 'Offline setup was unavailable. You can still use Snapstack while connected.' : 'A Snapstack update is available.')}</span>
        {needRefresh && saveState !== 'saving' && <button onClick={() => void updateServiceWorker(true)}>Update</button>}
        {actionProblem && <button className="icon-button" aria-label="Dismiss message" onClick={() => setActionProblem('')}><X size={16} /></button>}
      </div>}
      <div className="notebook-layout">
        <section className="notes-panel" aria-label="Notes list">
          <header className="notes-heading">
            <h1>{section}</h1>
            <button className="icon-button quick-scan" aria-label="Quick scan to text" title="Scan to text" onClick={() => startScan('text')} disabled={!library}><ScanLine size={17} /> Scan</button>
          </header>
          <div className="search-field">
            <Search size={17} aria-hidden="true" />
            <input ref={searchInput} type="search" value={query} onChange={event => setQuery(event.target.value)}
              onKeyDown={event => { if (event.key === 'Escape') setQuery('') }}
              placeholder="Search notes…" aria-label="Search notes" aria-keyshortcuts="Control+K Meta+K" />
            {query && <button className="icon-button search-clear" aria-label="Clear search" onClick={() => { setQuery(''); searchInput.current?.focus() }}><X size={15} /></button>}
          </div>
          <div className="notes-panel-heading">
            <span>{notes.length} {notes.length === 1 ? 'note' : 'notes'}</span>
            <label className="sort-field"><select aria-label="Sort notes" value={sort} onChange={event => setSort(event.target.value)}>
              <option value="recent">Most recent</option><option value="title">Title</option></select><ChevronDown size={13} /></label>
          </div>
          <div className="note-cards">
            {notes.map(item => {
              const subject = subjects.find(entry => entry.id === item.subjectId)
              return <button key={item.id} onClick={() => launchNote(item.id)} aria-current={note?.id === item.id ? 'true' : undefined}
                className={'note-card' + (note?.id === item.id ? ' note-selected' : '')}>
                <span className="card-top"><strong>{titleOf(item)}</strong>{item.pinned && <Pin size={13} className="card-pin" />}</span>
                <span className="card-excerpt">{excerpt(item)}</span>
                <span className="card-bottom"><span className={'card-subject subject-' + (subject?.color ?? 'violet')}><span className="subject-dot" />{subject?.name ?? 'General'}</span>
                  <time className="card-date" dateTime={new Date(item.updatedAt).toISOString()}>{shortDate(item.updatedAt)}</time></span>
              </button>
            })}
            {!notes.length && <div className="list-empty">{library ? (cleanQuery ? 'No matching notes.' : 'No notes here yet.') : 'Opening your notebook…'}
              {cleanQuery && <button type="button" onClick={() => { setQuery(''); searchInput.current?.focus() }}>Clear search</button>}
            </div>}
          </div>
        </section>
        <div className="editor-column">
          {note ? <Editor key={note.id} note={note} subjects={subjects} active={activeBlock} onFocus={setActiveBlock}
            onChange={patch => updateNote(note.id, () => patch)} onBlock={(blockId, patch) => updateBlock(note.id, blockId, patch)}
            onContinue={(block, start, end) => continueBlock(note.id, block, start, end)}
            onAdd={style => addText(note.id, style)} onStyle={style => {
              const block = note.blocks.find(item => item.id === activeBlock)
              if (block?.kind === 'text') { updateBlock(note.id, block.id, { style }); focusBlock(block.id) }
              else addText(note.id, style)
            }} onMove={(blockId, delta) => moveBlock(note.id, blockId, delta)} onRemove={block => removeBlock(note.id, block)}
            onScan={() => startScan('text')} onPictures={() => startScan('picture')} onScanEdit={(scan, replace) => void editScan(note.id, scan, replace)} onOcr={scan => setOcr({ note: note.id, scan })}
            onSummarize={() => openSummary(note)} onExport={() => setExportOpen(true)} onDelete={() => setDeleteNote(note)}
            scanMessage={scanConfirmation?.note === note.id ? scanConfirmation.message : undefined} /> :
            <div className="editor-panel empty-editor"><FileText size={30} strokeWidth={1.5} /><h2>{cleanQuery ? 'No matching notes' : 'No note selected'}</h2>
              {!cleanQuery && <button className="button secondary" onClick={() => startScan('text')} disabled={!library}><ScanLine size={16} /> Scan to text</button>}</div>}
        </div>
      </div>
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
    {deleteNote && <Modal title="Delete note?" onClose={() => setDeleteNote(undefined)}>
      <div className="modal-body"><p className="help">“{titleOf(deleteNote)}” and its scanned pages will be removed from this device.</p></div>
      <div className="modal-footer"><button className="button secondary" onClick={() => setDeleteNote(undefined)}>Cancel</button>
        <button className="button danger" onClick={() => removeNote(deleteNote)}>Delete note</button></div>
    </Modal>}
    {scanTarget && !scanFiles && <ScanPicker onClose={closeScan} onFiles={setScanFiles} single={Boolean(scanTarget.replace)} toText={scanTarget.mode === 'text'} />}
    {scanTarget && scanFiles && (scanTarget.mode === 'text'
      ? <ScanToText files={scanFiles} onClose={closeScan} onInsert={pages => insertScannedText(scanTarget, pages)}
          onPictures={files => { setScanTarget({ ...scanTarget, mode: 'picture' }); setScanFiles(files) }} />
      : <Scanner files={scanFiles} onPage={attachScan} onClose={closeScan} replacing={Boolean(scanTarget.replace)} />)}
    {ocr && <Ocr scan={ocr.scan} onClose={() => setOcr(undefined)} onInsert={parts => {
      const blocks = parts.map(part => textBlock(part.style, part.text))
      insertBlocks(ocr.note, ocr.scan.id, blocks)
      setOcr(undefined)
      if (blocks[0]) focusBlock(blocks[0].id)
    }} />}
    {noteSummary && <NoteSummary noteTitle={titleOf(noteSummary.note)} points={noteSummary.points} onAdd={addSummary} onClose={() => setNoteSummary(undefined)} />}
    {exportOpen && library && <Export notes={library.notes} subjects={subjects} current={note} onClose={() => setExportOpen(false)} />}
    {installHelp && <Modal title="Install Snapstack" onClose={() => setInstallHelp(false)}>
      <div className="modal-body install-help"><CircleHelp size={23} /><div><p>On iPhone or iPad, open Snapstack in Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.</p>
        <p>On supported desktop and Android browsers, look for <strong>Install</strong> in the browser menu or address bar.</p>
        {import.meta.env.DEV && <p>For local install and offline testing, run the production build and open the preview URL.</p>}</div></div>
      <div className="modal-footer"><button className="button primary" onClick={() => setInstallHelp(false)}><Sparkles size={16} /> Done</button></div>
    </Modal>}
  </div>
}









