import { useState } from 'react'
import { BookOpenCheck, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { id, titleOf, type Flashcard, type Note } from './model'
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

export function Study({ cards, notes, onGrade, onRemove, onClose }: {
  cards: Flashcard[]; notes: Note[]; onGrade: (card: Flashcard) => void; onRemove: (id: string) => void; onClose: () => void
}) {
  const names = new Map(notes.map(note => [note.id, titleOf(note)]))
  const available = cards.filter(card => names.has(card.noteId))
  const due = available.filter(card => card.dueAt <= Date.now())
    .sort((a, b) => a.reviewedAt - b.reviewedAt || a.dueAt - b.dueAt)
  const [all, setAll] = useState(false)
  const [revealed, setRevealed] = useState<string>()
  const [removing, setRemoving] = useState<string>()
  const active = due[0]
  return <Modal title="Study" onClose={onClose}>
    <div className="modal-body feature-fields">
      <div className="study-tabs" aria-label="Study view">
        <button className="button secondary" aria-pressed={!all} onClick={() => setAll(false)}>Review queue <span>{due.length}</span></button>
        <button className="button secondary" aria-pressed={all} onClick={() => setAll(true)}>Flashcards <span>{available.length}</span></button>
      </div>
      {all ? available.length ? <ul className="feature-list">
        {available.map(card => <li key={card.id}><div><strong>{card.prompt}</strong><small>{names.get(card.noteId)}</small></div>
          {removing === card.id ? <div className="button-row">
            <button className="button secondary" onClick={() => setRemoving(undefined)}>Cancel</button>
            <button className="button danger" onClick={() => { onRemove(card.id); setRemoving(undefined) }}>Remove</button>
          </div> : <button className="icon-button" aria-label={'Remove flashcard: ' + card.prompt} onClick={() => setRemoving(card.id)}><Trash2 size={16} /></button>}
        </li>)}
      </ul> : <p className="help">Open a note and choose Make flashcard from a text block.</p>
      : active ? <div className="study-card">
        <p className="help">{names.get(active.noteId)}</p>
        <strong>{active.prompt}</strong>
        {revealed === active.id ? <p className="study-answer" role="status">{active.answer}</p> :
          <button className="button secondary" onClick={() => setRevealed(active.id)}>Reveal answer</button>}
      </div> : <div className="study-card"><BookOpenCheck size={24} /><strong>{available.length ? 'Review complete' : 'No flashcards yet'}</strong>
        <p className="help">{available.length ? 'Come back when your next cards are due.' : 'Open a note and choose Make flashcard from a text block.'}</p>
      </div>}
    </div>
    {!all && active && revealed === active.id && <footer className="modal-footer">
      <button className="button secondary" onClick={() => { setRevealed(undefined); onGrade(gradeCard(active, false)) }}><RotateCcw size={16} /> Review again</button>
      <button className="button primary" onClick={() => { setRevealed(undefined); onGrade(gradeCard(active, true)) }}>Got it</button>
    </footer>}
  </Modal>
}
