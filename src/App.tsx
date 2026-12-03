import { useEffect, useRef, useState } from 'react'
import { BookOpen, BookOpenText, Check, ChevronDown, ChevronLeft, CircleHelp, CloudOff, Download, FileText, HardDrive, LibraryBig, Menu as MenuIcon, Pin, Plus, ScanLine, Search, Smartphone, Sparkles, X } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Editor, Menu } from './Editor'
import { Export } from './Export'
import { Ocr } from './Ocr'
import { Scanner, ScanPicker } from './Scanner'
import { ScanToText } from './ScanToText'
import { colors, excerpt, id, shortDate, textBlock, titleOf, type Block, type Library, type Note, type ScanBlock, type Subject, type TextBlock, type TextStyle } from './model'
import { openLibrary, pruneScans, readScan, retireScan, saveLibrary, saveScan } from './storage'
import { asset, Modal } from './ui'

type View = 'all' | 'pinned' | string
type ScanTarget = { note: string; after: string | null; mode: 'text' | 'picture'; replace?: ScanBlock }
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
type SaveState = 'loading' | 'saved' | 'saving' | 'temporary' | 'error'

function installIsStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
}

export function App() {
  const libraryRef = useRef<Library | null>(null)
  const storageAvailable = useRef(false)
  const pendingSave = useRef(0)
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
  const [scanConfirmation, setScanConfirmation] = useState<{ note: string; message: string }>()
  const [ocr, setOcr] = useState<{ note: string; scan: ScanBlock }>()
  const [exportOpen, setExportOpen] = useState(false)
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

  function launchNote(noteId: string) {
    setSelected(noteId)
    setActiveBlock(null)
    setMobileNote(true)
  }

  function browse(next: View) {
    setView(next)
    setQuery('')
    setDrawer(false)
    setMobileNote(false)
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
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.note-title')?.focus())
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

  function focusBlock(blockId: string) {
    setActiveBlock(blockId)
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('[data-block="' + blockId + '"]')?.focus())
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
        setSelected(target.id)
        setMobileNote(true)
      }
      setScanTarget({ note: target.id, after: note ? activeBlock : null, mode })
    }
  }

  function insertScannedText(target: ScanTarget, texts: string[]) {
    const blocks = texts.map(text => textBlock('text', text))
    const last = blocks.at(-1)
    if (!last) return
    insertBlocks(target.note, target.after, blocks)
    setScanTarget(current => current ? { ...current, after: last.id } : current)
    setActiveBlock(last.id)
    setScanConfirmation({
      note: target.note,
      message: texts.length === 1 ? 'Text added to note' : 'Text added from ' + texts.length + ' photos',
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
  const notes = (library?.notes ?? []).filter(note => {
    const matchesView = view === 'all' || (view === 'pinned' ? note.pinned : note.subjectId === view)
    const matchesSearch = !cleanQuery || [titleOf(note), ...note.tags, ...note.blocks.flatMap(block => block.kind === 'text' ? [block.text] : [])]
      .some(text => text.toLowerCase().includes(cleanQuery))
    return matchesView && matchesSearch
  }).sort((a, b) => sort === 'title' ? titleOf(a).localeCompare(titleOf(b)) : b.updatedAt - a.updatedAt)
  const note = notes.find(item => item.id === selected) ?? (!mobileNote ? notes[0] : undefined)
  const saveLabel = { loading: 'Opening notebook…', saving: 'Saving…', saved: 'Saved on this device', temporary: 'Temporary session', error: 'Changes not saved' }[saveState]

  return <div className={'app-shell' + (mobileNote && note ? ' showing-note' : '')}>
    {drawer && <button className="drawer-backdrop" aria-label="Close navigation" onClick={() => setDrawer(false)} />}
    <aside className={'sidebar' + (drawer ? ' drawer-open' : '')} aria-label="Notebook navigation">
      <button className="brand" aria-label="Snapstack home" onClick={() => browse('all')}><img src={asset('logo.svg')} alt="" /></button>
      <div className="sidebar-content">
        <div className="sidebar-heading">Workspace</div>
        <nav className="main-nav" aria-label="Workspace">
          <button className={view === 'all' ? 'nav-active' : ''} aria-current={view === 'all' ? 'page' : undefined} onClick={() => browse('all')}><LibraryBig size={18} /> All notes</button>
          <button className={view === 'pinned' ? 'nav-active' : ''} aria-current={view === 'pinned' ? 'page' : undefined} onClick={() => browse('pinned')}><Pin size={18} /> Pinned</button>
        </nav>
        <div className="sidebar-heading subject-heading"><span>Subjects</span><button className="icon-button" title="Add subject" aria-label="Add subject" onClick={() => editSubject('new')}><Plus size={17} /></button></div>
        <nav className="subject-nav" aria-label="Subjects">{subjects.map(subject => <div key={subject.id} className={'nav-subject subject-' + subject.color + (view === subject.id ? ' nav-active' : '')}>
          <button aria-current={view === subject.id ? 'page' : undefined} onClick={() => browse(subject.id)}><span className="subject-dot" />{subject.name}</button>
          <Menu label={subject.name + ' options'}><button onClick={() => editSubject(subject)}>Edit subject</button></Menu>
        </div>)}</nav>
        <button className="sidebar-new" onClick={() => editSubject('new')}><Plus size={16} /> New subject</button>
      </div>
      <div className="sidebar-footer">
        {!installed && <button className="install-button" onClick={() => void install()}>
          <span className="install-icon"><Smartphone size={17} /></span>
          <span><strong>Install Snapstack</strong><small>Open it like an app</small></span>
        </button>}
        <div className="device-state">{offline ? <CloudOff size={15} /> : <HardDrive size={15} />}<span>{offline ? 'Working offline' : offlineReady ? 'Ready offline' : 'Device-only workspace'}</span></div>
      </div>
    </aside>
    <main className="workspace">
      <header className="topbar">
        <div className="topbar-location">
          <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setDrawer(true)}><MenuIcon size={22} /></button>
          <button className="icon-button mobile-back" aria-label="Back to notes" onClick={() => { setMobileNote(false); setActiveBlock(null) }}><ChevronLeft size={22} /></button>
          <BookOpen size={18} className="breadcrumb-icon" /><span>{section}</span>
        </div>
        <div className="topbar-actions">
          <button className="button secondary export-action" aria-label="Export PDF" onClick={() => setExportOpen(true)} disabled={!library?.notes.length}><Download size={16} /><span>Export PDF</span></button>
          <button className="button primary new-note-action" onClick={newNote} disabled={!library}><Plus size={18} /><span>New note</span></button>
        </div>
      </header>
      {(problem || actionProblem || pwaError || needRefresh) && <div className="notice" role="status">
        <span>{problem || actionProblem || (pwaError ? 'Offline setup was unavailable. You can still use Snapstack while connected.' : 'A Snapstack update is available.')}</span>
        {needRefresh && saveState !== 'saving' && <button onClick={() => void updateServiceWorker(true)}>Update</button>}
        {actionProblem && <button className="icon-button" aria-label="Dismiss message" onClick={() => setActionProblem('')}><X size={16} /></button>}
      </div>}
      <div className="workspace-content">
        <section className="workspace-banner" aria-labelledby="page-title">
          <div className="banner-icon"><BookOpenText size={25} strokeWidth={1.75} /></div>
          <div><h1 id="page-title">{section}</h1><p>{activeSubject ? 'Your notes for ' + activeSubject.name + '.' : view === 'pinned' ? 'Keep the important stuff close.' : 'Class notes, scans, and study material in one place.'}</p></div>
          <button className="button scan-banner-button" onClick={() => startScan('text')} disabled={!library}><ScanLine size={18} /> Scan to text</button>
        </section>
        <div className="notebook-layout">
          <section className="notes-panel" aria-label="Notes list">
            <label className="search-field"><Search size={17} /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search notes…" aria-label="Search notes" /></label>
            <div className="notes-panel-heading">
              <span>{notes.length} {notes.length === 1 ? 'note' : 'notes'}</span>
              <label className="sort-field"><select aria-label="Sort notes" value={sort} onChange={event => setSort(event.target.value)}>
                <option value="recent">Recently edited</option><option value="title">Title</option></select><ChevronDown size={13} /></label>
            </div>
            <div className="note-cards">
              {notes.map(item => {
                const subject = subjects.find(entry => entry.id === item.subjectId)
                return <button key={item.id} onClick={() => launchNote(item.id)} aria-current={note?.id === item.id ? 'true' : undefined}
                  className={'note-card' + (note?.id === item.id ? ' note-selected' : '')}>
                  <span className="card-top"><span className={'card-subject subject-' + (subject?.color ?? 'violet')}><span className="subject-dot" />{subject?.name ?? 'General'}</span>{item.pinned && <Pin size={13} className="card-pin" />}</span>
                  <strong>{titleOf(item)}</strong><span className="card-excerpt">{excerpt(item)}</span>
                  <span className="card-date">{shortDate(item.updatedAt)}</span>
                </button>
              })}
              {!notes.length && <div className="list-empty">{library ? (cleanQuery ? 'No matching notes.' : 'No notes here yet.') : 'Opening your notebook…'}</div>}
            </div>
            <button className="list-add" onClick={newNote} disabled={!library}><Plus size={17} /> New note</button>
          </section>
          <div className="editor-column">
            {note ? <Editor key={note.id} note={note} subjects={subjects} active={activeBlock} onFocus={setActiveBlock}
              onChange={patch => updateNote(note.id, () => patch)} onBlock={(blockId, patch) => updateBlock(note.id, blockId, patch)}
              onAdd={style => addText(note.id, style)} onStyle={style => {
                const block = note.blocks.find(item => item.id === activeBlock)
                if (block?.kind === 'text') { updateBlock(note.id, block.id, { style }); focusBlock(block.id) }
                else addText(note.id, style)
              }} onMove={(blockId, delta) => moveBlock(note.id, blockId, delta)} onRemove={block => removeBlock(note.id, block)}
              onScan={() => startScan('text')} onPictures={() => startScan('picture')} onScanEdit={(scan, replace) => void editScan(note.id, scan, replace)} onOcr={scan => setOcr({ note: note.id, scan })}
              onExport={() => setExportOpen(true)} onDelete={() => setDeleteNote(note)} /> :
              <div className="editor-panel empty-editor"><div className="empty-icon"><FileText size={29} /></div><h2>{cleanQuery ? 'No notes found' : 'Your next idea goes here'}</h2>
                <p>{cleanQuery ? 'Try a different search to find your note.' : 'Write down a lesson or scan a page to get started.'}</p>
                {!cleanQuery && <button className="button primary" onClick={newNote} disabled={!library}><Plus size={17} /> New note</button>}</div>}
            {note && scanConfirmation?.note === note.id && <div className="scan-confirmation" role="status"><Check size={15} />{scanConfirmation.message}</div>}
            <div className="editor-status" role="status">
              {saveState === 'saved' ? <Check size={15} /> : <HardDrive size={14} />}{saveLabel}
            </div>
          </div>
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
      ? <ScanToText files={scanFiles} onClose={closeScan} onInsert={texts => insertScannedText(scanTarget, texts)}
          onPictures={files => { setScanTarget({ ...scanTarget, mode: 'picture' }); setScanFiles(files) }} />
      : <Scanner files={scanFiles} onPage={attachScan} onClose={closeScan} replacing={Boolean(scanTarget.replace)} />)}
    {ocr && <Ocr scan={ocr.scan} onClose={() => setOcr(undefined)} onInsert={value => {
      const block = textBlock('text', value)
      insertBlocks(ocr.note, ocr.scan.id, [block])
      setOcr(undefined)
      focusBlock(block.id)
    }} />}
    {exportOpen && library && <Export notes={library.notes} subjects={subjects} current={note} onClose={() => setExportOpen(false)} />}
    {installHelp && <Modal title="Install Snapstack" onClose={() => setInstallHelp(false)}>
      <div className="modal-body install-help"><CircleHelp size={23} /><div><p>On iPhone or iPad, open Snapstack in Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.</p>
        <p>On supported desktop and Android browsers, look for <strong>Install</strong> in the browser menu or address bar.</p>
        {import.meta.env.DEV && <p>For local install and offline testing, run the production build and open the preview URL.</p>}</div></div>
      <div className="modal-footer"><button className="button primary" onClick={() => setInstallHelp(false)}><Sparkles size={16} /> Done</button></div>
    </Modal>}
  </div>
}


