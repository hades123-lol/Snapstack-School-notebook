import { useMemo, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { cardKey, kindLabels, suggestFlashcards, type CardIdea } from './autoCards'
import { titleOf, type Flashcard, type Note, type Subject } from './model'
import { Modal, Select } from './ui'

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
        <div className="field">Subject
          <Select label="Subject" value={subject} onChange={value => { setSubject(value); setNoteId(''); setExcluded(new Set()) }}
            options={[{ value: '', label: 'All subjects' }, ...subjects.map(item => ({ value: item.id, label: item.name }))]} />
        </div>
        <div className="field">Note
          <Select label="Note" value={note?.id ?? ''} onChange={value => { setNoteId(value); setExcluded(new Set()) }} placeholder="No notes"
            options={scoped.map(item => ({ value: item.id, label: titleOf(item) }))} />
        </div>
      </div>
      {ideas.length > 0 && <p className="help">Found {ideas.length} cards in a mix of fill-in-the-blank, identification and question styles. Untick any you don’t want.</p>}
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
            }} /><div><span className={'kind-badge kind-' + (card.kind ?? 'basic')}>{kindLabels[card.kind ?? 'basic']}</span><strong>{card.prompt}</strong><span>Answer: {card.answer}</span></div></label>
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
