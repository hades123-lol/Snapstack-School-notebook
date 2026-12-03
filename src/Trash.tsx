import { useState } from 'react'
import { RotateCcw, Trash2 } from 'lucide-react'
import { shortDate, titleOf, type TrashedNote } from './model'
import { Modal } from './ui'

export function Trash({ entries, onRestore, onRemove, onClose }: {
  entries: TrashedNote[]; onRestore: (id: string) => void; onRemove: (id: string) => void; onClose: () => void
}) {
  const [confirm, setConfirm] = useState<string>()
  return <Modal title="Recently deleted" onClose={onClose}>
    <div className="modal-body">
      {entries.length ? <ul className="feature-list">{entries.map(({ note, deletedAt }) => <li key={note.id}>
        <div><strong>{titleOf(note)}</strong><small>Deleted {shortDate(deletedAt)}</small></div>
        {confirm === note.id ? <div className="trash-confirm">
          <p className="help">Permanently delete this note, its scans, and its flashcards?</p>
          <div className="button-row">
            <button className="button secondary" onClick={() => setConfirm(undefined)}>Cancel</button>
            <button className="button danger" onClick={() => { onRemove(note.id); setConfirm(undefined) }}>Delete permanently</button>
          </div>
        </div> : <div className="button-row">
          <button className="button secondary" aria-label={'Restore ' + titleOf(note)} onClick={() => onRestore(note.id)}><RotateCcw size={15} /> Restore</button>
          <button className="icon-button danger-text" aria-label={'Delete permanently: ' + titleOf(note)} onClick={() => setConfirm(note.id)}><Trash2 size={16} /></button>
        </div>}
      </li>)}</ul> : <p className="help">No recently deleted notes.</p>}
    </div>
  </Modal>
}
