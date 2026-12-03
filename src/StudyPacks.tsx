import { useEffect, useState } from 'react'
import { Download, Share2 } from 'lucide-react'
import { inspectStudyPack, makeStudyPack, studyPackContents } from './backup'
import { titleOf, type Library, type Note } from './model'
import { Modal } from './ui'

function details(library: Library) {
  const notes = library.notes.length
  const cards = library.cards?.length ?? 0
  const photos = library.notes.flatMap(note => note.blocks).filter(block => block.kind === 'scan').length
  return [notes + (notes === 1 ? ' note' : ' notes'), cards + (cards === 1 ? ' flashcard' : ' flashcards'),
    photos + (photos === 1 ? ' photo' : ' photos')].join(' · ')
}

export function StudyPacks({ library, current, onClose, onImport }: {
  library: Library; current?: Note; onClose: () => void; onImport: (file: File) => Promise<void>
}) {
  const [tab, setTab] = useState<'create' | 'import'>('create')
  const [selected, setSelected] = useState(() => new Set(current ? [current.id] : []))
  const [photos, setPhotos] = useState(false)
  const [incoming, setIncoming] = useState<{ file: File; library: Library }>()
  const [outgoing, setOutgoing] = useState<{ file: File; url: string }>()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const contents = studyPackContents(library, selected, photos)

  useEffect(() => { if (outgoing) return () => URL.revokeObjectURL(outgoing.url) }, [outgoing])

  async function run(label: string, action: () => Promise<void>) {
    if (busy) return
    setBusy(label)
    setError('')
    setFeedback('')
    try { await action() }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'The study pack could not be opened.') }
    finally { setBusy('') }
  }

  async function prepare() {
    const file = new File([await makeStudyPack(contents)], 'snapstack-study-pack.json', { type: 'application/json' })
    setOutgoing({ file, url: URL.createObjectURL(file) })
  }

  return <Modal title="Study packs" onClose={() => { if (!busy) onClose() }}>
    <div className="modal-body feature-fields">
      <div className="button-row study-tabs" aria-label="Study pack actions">
        <button className="button secondary" disabled={!!busy} aria-pressed={tab === 'create'} onClick={() => { setTab('create'); setError(''); setFeedback('') }}>Create pack</button>
        <button className="button secondary" disabled={!!busy} aria-pressed={tab === 'import'} onClick={() => { setTab('import'); setError(''); setFeedback('') }}>Import pack</button>
      </div>
      {tab === 'create' ? <>
        <p className="help">Choose the notes to send. Their flashcards are included. Your review progress stays on this device.</p>
        <fieldset className="export-notes pack-notes"><legend>Notes to include</legend>
          {library.notes.map(note => <label key={note.id}>
            <input type="checkbox" disabled={!!busy} checked={selected.has(note.id)} onChange={event => {
              const next = new Set(selected)
              if (event.target.checked) next.add(note.id)
              else next.delete(note.id)
              setSelected(next)
              setOutgoing(undefined)
            }} />
            <span>{titleOf(note)}<small>{library.subjects.find(subject => subject.id === note.subjectId)?.name}</small></span>
          </label>)}
          {!library.notes.length && <p className="help">Create a note to make a study pack.</p>}
        </fieldset>
        <label className="review-toggle"><input type="checkbox" checked={photos} disabled={!!busy}
          onChange={event => { setPhotos(event.target.checked); setOutgoing(undefined) }} /> Include attached photos</label>
        <p className="pack-count" role="status">{details(contents)}</p>
      </> : <>
        <p className="help">Import a study pack to add copies of the notes and start a fresh flashcard review.</p>
        <label className="field">Choose study pack<input type="file" accept=".json,application/json" disabled={!!busy} onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (!file) return
          setIncoming(undefined)
          void run('Checking pack…', async () => setIncoming({ file, library: await inspectStudyPack(file) }))
        }} /></label>
        {incoming && <div className="template-preview"><strong>{details(incoming.library)}</strong>
          <ul>{incoming.library.notes.map(note => <li key={note.id}>{titleOf(note)}</li>)}</ul>
        </div>}
      </>}
      {busy && <p className="help" role="status">{busy}</p>}
      {feedback && <p className="help" role="status">{feedback}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
    </div>
    <footer className="modal-footer">
      {tab === 'create' ? outgoing ? <>
        {navigator.canShare?.({ files: [outgoing.file] }) && <button className="button secondary" disabled={!!busy} onClick={() => {
          void run('Sharing…', async () => {
            try { await navigator.share({ files: [outgoing.file] }) }
            catch (problem) { if (!(problem instanceof DOMException && problem.name === 'AbortError')) throw problem }
          })
        }}><Share2 size={16} /> Share</button>}
        <a className="button primary" href={outgoing.url} download={outgoing.file.name}><Download size={16} /> Download study pack</a>
      </> : <button className="button primary" disabled={!!busy || !contents.notes.length} onClick={() => void run('Preparing pack…', prepare)}>Prepare pack</button>
      : <button className="button primary" disabled={!!busy || !incoming} onClick={() => {
        if (!incoming) return
        void run('Importing…', async () => {
          await onImport(incoming.file)
          setIncoming(undefined)
          setFeedback('Study pack imported. Your cards are ready in Study.')
        })
      }}>Import notes and cards</button>}
    </footer>
  </Modal>
}
