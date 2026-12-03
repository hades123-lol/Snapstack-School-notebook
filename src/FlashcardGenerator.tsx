import { useMemo, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { cardKey, suggestFlashcards, type CardIdea } from './autoCards'
import { titleOf, type Flashcard, type Note, type Subject } from './model'
import { Modal } from './ui'

export function AutoCards({ notes, subjects, cards, initialNote, initialSubject, onAdd, onClose }: {
  notes: Note[]; subjects: Subject[]; cards: Flashcard[]; initialNote?: string; initialSubject?: string
  onAdd: (note: Note, ideas: CardIdea[]) => void; onClose: () => void
}) {
  const suggestedNote = notes.find(note => note.id === initialNote)
  const [subject, setSubject] = useState(suggestedNote?.subjectId ?? initialSubject ?? '')
  const [noteId, setNoteId] = useState(initialNote ?? '')
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set())
  const scoped = notes.filter(note => !subject || note.subjectId === subject)
  const note = scoped.find(note => note.id === noteId) ?? scoped[0]
  const ideas = useMemo(() => note ? suggestFlashcards(note, cards) : [], [note, cards])
  const selected = ideas.filter(card => !excluded.has(cardKey(card)))

  return <Modal title="Generate flashcards" onClose={onClose} wide>
    <div className="modal-body feature-fields">
      <div className="study-filters">
        <label className="field">Subject<select value={subject} onChange={event => {
          setSubject(event.target.value); setNoteId(''); setExcluded(new Set())
        }}>
          <option value="">All subjects</option>
          {subjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label className="field">Note<select value={note?.id ?? ''} onChange={event => {
          setNoteId(event.target.value); setExcluded(new Set())
        }}>
          {!scoped.length && <option value="">No notes</option>}
          {scoped.map(item => <option key={item.id} value={item.id}>{titleOf(item)}</option>)}
        </select></label>
      </div>
      {ideas.length ? <ul className="auto-suggestions">
        {ideas.map(card => {
          const key = cardKey(card)
          return <li key={key}>
            <label><input type="checkbox" checked={!excluded.has(key)} onChange={event => {
              const checked = event.target.checked
              setExcluded(current => {
                const next = new Set(current)
                if (checked) next.delete(key)
                else next.add(key)
                return next
              })
            }} /><div><strong>{card.prompt}</strong><span>Answer: {card.answer}</span></div></label>
          </li>
        })}
      </ul> : <p className="help">{note ? 'No new cards found. Add a definition, formula, or complete sentence to this note.' : 'Create a note first to generate cards.'}</p>}
    </div>
    <footer className="modal-footer">
      <button className="button secondary" onClick={onClose}>Cancel</button>
      <button className="button primary" disabled={!note || !selected.length}
        onClick={() => { if (note) onAdd(note, selected) }}><Sparkles size={16} /> Add {selected.length} {selected.length === 1 ? 'card' : 'cards'}</button>
    </footer>
  </Modal>
}
