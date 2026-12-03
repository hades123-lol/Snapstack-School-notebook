import { useEffect, useRef, useState } from 'react'
import { BookOpenCheck, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react'
import { id, titleOf, type Flashcard, type Note, type Subject } from './model'
import { Modal } from './ui'

const intervals = [1, 3, 7, 14, 30]
export function gradeCard(card: Flashcard, remembered: boolean, now = Date.now()): Flashcard {
  if (!remembered) return { ...card, streak: 0, dueAt: now, reviewedAt: now }
  const days = intervals[Math.min(card.streak, intervals.length - 1)]
  return { ...card, streak: card.streak + 1, dueAt: now + days * 86_400_000, reviewedAt: now }
}

export function FlashcardEditor({ note, source, selection, onSave, onClose }: {
  note: Note; source: string; selection: string; onSave: (card: Flashcard) => void; onClose: () => void
}) {
  const [answer, setAnswer] = useState(selection)
  const [prompt, setPrompt] = useState(selection && source.includes(selection) ? source.replace(selection, '___') : '')
  const [error, setError] = useState('')
  return <Modal title="Make flashcard" onClose={onClose}>
    <form onSubmit={event => {
      event.preventDefault()
      if (!prompt.trim() || !answer.trim()) { setError('Enter a prompt and an answer.'); return }
      onSave({ id: id(), noteId: note.id, prompt: prompt.trim(), answer: answer.trim(), streak: 0, dueAt: Date.now(), reviewedAt: 0 })
    }}>
      <div className="modal-body feature-fields">
        <p className="help">{titleOf(note)}</p>
        {source && <blockquote className="card-source">{source}</blockquote>}
        <label className="field">Answer<textarea autoFocus value={answer} onChange={event => { setAnswer(event.target.value); setError('') }} maxLength={2500} placeholder="Text you want to remember" /></label>
        {source && <button type="button" className="button secondary" disabled={!answer.trim() || !source.includes(answer.trim())}
          onClick={() => setPrompt(source.replace(answer.trim(), '___'))}>Hide answer in line</button>}
        <label className="field">Prompt<textarea value={prompt} onChange={event => { setPrompt(event.target.value); setError('') }} maxLength={3000} placeholder="Question or line with a blank" /></label>
        {error && <p className="error-message" role="alert">{error}</p>}
      </div>
      <footer className="modal-footer"><button className="button primary" type="submit"><Plus size={16} /> Save flashcard</button></footer>
    </form>
  </Modal>
}

function normalizeAnswer(answer: string) {
  return answer.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()
}

type ReviewItem = { id: string; retry: boolean }
type Session = {
  queue: ReviewItem[]
  index: number
  initialCount: number
  remembered: number
  deferred: string[]
}

type CardDraft = { id: string; prompt: string; answer: string }

export function Study({ cards, notes, subjects, initialNote, initialSubject, onUpdate, onRemove, onGenerate }: {
  cards: Flashcard[]; notes: Note[]; subjects: Subject[]; initialNote?: string; initialSubject?: string
  onUpdate: (card: Flashcard) => void; onRemove: (id: string) => void; onGenerate: (note?: string, subject?: string) => void
}) {
  const notesById = new Map(notes.map(note => [note.id, note]))
  const available = cards.filter(card => notesById.has(card.noteId))
  const [subject, setSubject] = useState(initialSubject ?? '')
  const [note, setNote] = useState(initialNote ?? '')
  const [tab, setTab] = useState<'review' | 'cards'>('review')
  const [session, setSession] = useState<Session>()
  const [response, setResponse] = useState('')
  const [result, setResult] = useState<'checked' | 'revealed'>()
  const [removing, setRemoving] = useState<string>()
  const [draft, setDraft] = useState<CardDraft>()
  const prompt = useRef<HTMLParagraphElement>(null)
  const feedback = useRef<HTMLDivElement>(null)
  const selectedSubject = subjects.some(item => item.id === subject) ? subject : ''
  const subjectNames = new Map(subjects.map(item => [item.id, item.name]))
  const scopedNotes = notes.filter(item => !selectedSubject || item.subjectId === selectedSubject)
    .sort((a, b) => (subjectNames.get(a.subjectId) ?? '').localeCompare(subjectNames.get(b.subjectId) ?? '')
      || titleOf(a).localeCompare(titleOf(b)))
  const selectedNote = scopedNotes.some(item => item.id === note) ? note : ''
  const scopedIds = new Set(scopedNotes.map(item => item.id))
  const scoped = available.filter(card => scopedIds.has(card.noteId) && (!selectedNote || card.noteId === selectedNote))
  const due = scoped.filter(card => card.dueAt <= Date.now())
    .sort((a, b) => a.dueAt - b.dueAt || a.reviewedAt - b.reviewedAt)
  const missed = due.filter(card => card.reviewedAt > 0 && card.streak === 0)
  const item = session?.queue[session.index]
  const active = item && available.find(card => card.id === item.id)

  useEffect(() => {
    prompt.current?.focus({ preventScroll: true })
  }, [session?.index])

  useEffect(() => {
    if (result) feedback.current?.focus()
  }, [result])

  function start(ids: string[]) {
    setResponse('')
    setResult(undefined)
    setSession({ queue: ids.map(id => ({ id, retry: false })), index: 0, initialCount: ids.length, remembered: 0, deferred: [] })
  }

  function grade(remembered: boolean) {
    if (!session || !item || !active || !result) return
    onUpdate(gradeCard(active, remembered))
    setResponse('')
    setResult(undefined)
    setSession({
      ...session,
      index: session.index + 1,
      remembered: session.remembered + Number(remembered),
      queue: !remembered && !item.retry ? [...session.queue, { id: item.id, retry: true }] : session.queue,
      deferred: !remembered && item.retry ? [...session.deferred, item.id] : session.deferred,
    })
  }

  function edit(card: Flashcard) {
    setRemoving(undefined)
    setDraft({ id: card.id, prompt: card.prompt, answer: card.answer })
  }

  if (session) {
    const finished = !item || !active
    const currentNote = active && notesById.get(active.noteId)
    const matches = result === 'checked' && active && normalizeAnswer(response) === normalizeAnswer(active.answer)
    const progress = item?.retry
      ? 'Retry ' + (session.index - session.initialCount + 1) + ' of ' + (session.queue.length - session.initialCount)
      : 'Card ' + (session.index + 1) + ' of ' + session.initialCount

    return <section className="study-workspace" aria-labelledby="study-page-title">
      <header className="study-page-header">
        <h1 id="study-page-title">{finished ? 'Review results' : 'Review session'}</h1>
        {!finished && <button className="button secondary" onClick={() => setSession(undefined)}>End review</button>}
      </header>
      <div className="study-page-content study-shell">
        {finished ? <section className="study-results">
          <h3>Session complete</h3>
          <dl><div><dt>Remembered</dt><dd>{session.remembered}</dd></div><div><dt>Still to review</dt><dd>{session.deferred.length}</dd></div></dl>
        </section> : <section className="study-session">
          <div className="study-session-meta"><span>{currentNote && titleOf(currentNote)}</span><strong aria-live="polite">{progress}</strong></div>
          <progress className="scan-progress" aria-label={progress} max={session.queue.length} value={session.index + 1} />
          <div className="study-card study-review-card" key={session.index}>
            <p className="study-prompt" ref={prompt} tabIndex={-1}>{active.prompt}</p>
            {result ? <div className="study-feedback" ref={feedback} tabIndex={-1}>
              {result === 'checked' && <>
                <p className={'study-match' + (matches ? ' study-match-correct' : '')}>{matches ? 'Answer matched' : 'Compare your answer with the saved one'}</p>
                <div className="study-answer study-attempt"><span>Your answer</span>{response.trim()}</div>
              </>}
              <div className="study-answer"><span>Saved answer</span>{active.answer}</div>
            </div> : <form id="study-answer-form" className="study-response feature-fields" onSubmit={event => {
              event.preventDefault()
              if (response.trim()) setResult('checked')
            }}>
              <label className="field">Your answer
                <textarea value={response} onChange={event => setResponse(event.target.value)}
                  rows={2} maxLength={2500} autoComplete="off" spellCheck={false} />
              </label>
            </form>}
          </div>
        </section>}
      </div>
      <footer className="study-page-footer">
        {finished ? <>
          <button className="button secondary" onClick={() => setSession(undefined)}>Back to Study</button>
          {!!session.deferred.length && <button className="button primary" onClick={() => start(session.deferred)}>Retry missed cards</button>}
        </> : result ? <>
          <button className="button secondary" onClick={() => grade(false)}><RotateCcw size={16} /> Review again</button>
          <button className="button primary" onClick={() => grade(true)}>Got it</button>
        </> : <>
          <button className="button secondary" type="button" onClick={() => setResult('revealed')}>Reveal answer</button>
          <button className="button primary" type="submit" form="study-answer-form" disabled={!response.trim()}>Check answer</button>
        </>}
      </footer>
    </section>
  }

  return <section className="study-workspace" aria-labelledby="study-page-title">
    <header className="study-page-header">
      <h1 id="study-page-title">Study</h1>
      <button className="button primary" disabled={!notes.length}
        onClick={() => onGenerate(selectedNote || undefined, selectedSubject || undefined)}><Sparkles size={16} /> Generate flashcards</button>
    </header>
    <div className="study-page-content study-shell">
      <div className="study-tabs" aria-label="Study view">
        <button className="button secondary" aria-pressed={tab === 'review'} onClick={() => setTab('review')}>Review</button>
        <button className="button secondary" aria-pressed={tab === 'cards'} onClick={() => setTab('cards')}>My Cards</button>
      </div>
      {notes.length ? <>
        <div className="study-filters">
          <label className="field">Subject<select value={selectedSubject} onChange={event => { setSubject(event.target.value); setNote(''); setDraft(undefined); setRemoving(undefined) }}>
            <option value="">All subjects</option>
            {subjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <label className="field">Note<select value={selectedNote} onChange={event => { setNote(event.target.value); setDraft(undefined); setRemoving(undefined) }}>
            <option value="">All notes</option>
            {scopedNotes.map(item => <option key={item.id} value={item.id}>{titleOf(item)}</option>)}
          </select></label>
        </div>
        {tab === 'review' ? <section className="study-card study-setup">
          <BookOpenCheck size={23} aria-hidden="true" />
          <div className="study-setup-copy">
            <h3>{due.length} {due.length === 1 ? 'card' : 'cards'} to review</h3>
            <p className="help">{due.length ? 'Type your answer, then check it against the card.' :
              scoped.length ? 'You’re caught up for this selection.' : 'Generate flashcards from a note to start reviewing.'}</p>
          </div>
          {due.length > 0 && <div className="study-start-actions">
            <button className="button primary" onClick={() => start(due.map(card => card.id))}>Start review</button>
            {missed.length > 0 && <button className="button secondary" onClick={() => start(missed.map(card => card.id))}>
              Practice missed cards ({missed.length})
            </button>}
          </div>}
        </section> : <div className="study-groups">
          {scopedNotes.filter(item => !selectedNote || item.id === selectedNote).map(entry => {
            const selectedCards = scoped.filter(card => card.noteId === entry.id)
            if (!selectedCards.length) return null
            return <section key={entry.id} className="study-group">
              <p className="study-subject">{subjectNames.get(entry.subjectId)}</p>
              <h3>{titleOf(entry)}</h3>
              <ul className="feature-list">{selectedCards.map(card => <li key={card.id}>
                {draft?.id === card.id ? <form className="feature-fields study-card-form" onSubmit={event => {
                  event.preventDefault()
                  if (!draft.prompt.trim() || !draft.answer.trim()) return
                  onUpdate({ ...card, prompt: draft.prompt.trim(), answer: draft.answer.trim() })
                  setDraft(undefined)
                }}>
                  <label className="field">Prompt<textarea required autoFocus maxLength={3000} value={draft.prompt}
                    onChange={event => setDraft({ ...draft, prompt: event.target.value })} /></label>
                  <label className="field">Answer<textarea required maxLength={2500} value={draft.answer}
                    onChange={event => setDraft({ ...draft, answer: event.target.value })} /></label>
                  <div className="button-row">
                    <button className="button secondary" type="button" onClick={() => setDraft(undefined)}>Cancel</button>
                    <button className="button primary" type="submit" disabled={!draft.prompt.trim() || !draft.answer.trim()}>Save changes</button>
                  </div>
                </form> : <>
                  <div><strong>{card.prompt}</strong><small>{card.answer}</small></div>
                  {removing === card.id ? <div className="button-row">
                    <button className="button secondary" onClick={() => setRemoving(undefined)}>Cancel</button>
                    <button className="button danger" onClick={() => { onRemove(card.id); setRemoving(undefined) }}>Remove</button>
                  </div> : <div className="button-row">
                    <button className="button secondary study-edit" aria-label={'Edit flashcard: ' + card.prompt} onClick={() => edit(card)}>Edit</button>
                    <button className="icon-button" aria-label={'Remove flashcard: ' + card.prompt} onClick={() => { setDraft(undefined); setRemoving(card.id) }}><Trash2 size={16} /></button>
                  </div>}
                </>}
              </li>)}</ul>
            </section>
          })}
          {!scoped.length && <p className="help">No flashcards for this selection.</p>}
        </div>}
      </> : <section className="study-card study-setup">
        <BookOpenCheck size={24} aria-hidden="true" />
        <h3>No notes yet</h3>
        <p className="help">Create a note to start making flashcards.</p>
      </section>}
    </div>
  </section>
}




