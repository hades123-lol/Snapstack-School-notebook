import { useState } from 'react'
import { Clipboard, Plus, TextSelect } from 'lucide-react'
import { Modal } from './ui'

export function NoteSummary({ noteTitle, points, onAdd, onClose }: {
  noteTitle: string
  points: string[]
  onAdd: () => void
  onClose: () => void
}) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'unavailable'>('idle')

  async function copy() {
    try {
      await navigator.clipboard.writeText(points.map(point => '• ' + point).join('\n'))
      setCopyState('copied')
    } catch {
      setCopyState('unavailable')
    }
  }

  return <Modal title="Note summary" onClose={onClose}>
    <div className="modal-body summary-body">
      <p className="summary-source">{noteTitle}</p>
      {points.length ? <ul className="summary-points">
        {points.map((point, index) => <li key={index}>{point}</li>)}
      </ul> : <div className="summary-empty">
        <TextSelect size={23} aria-hidden="true" />
        <p className="help">Add some text or use <strong>Scan to text</strong> first. The summary uses the text in this note.</p>
      </div>}
      {copyState === 'unavailable' && <p className="error-message" role="status">Clipboard unavailable. You can select the text or add it to your note.</p>}
      {copyState === 'copied' && <span className="summary-announcement" role="status">Summary copied</span>}
    </div>
    <footer className="modal-footer">
      {points.length ? <>
        <button className="button secondary" onClick={() => void copy()}><Clipboard size={16} />{copyState === 'copied' ? 'Copied' : 'Copy summary'}</button>
        <button className="button primary" onClick={onAdd}><Plus size={16} /> Add to note</button>
      </> : <button className="button secondary" onClick={onClose}>Done</button>}
    </footer>
  </Modal>
}


