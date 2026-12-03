import { Camera, FileText, ScanLine } from 'lucide-react'
import type { ScanDraft } from './scanDraft'

export function DraftCard({ draft, failed, note, onResume, onDiscard }: {
  draft: ScanDraft; failed: boolean; note?: string; onResume: () => void; onDiscard: () => void
}) {
  const Icon = draft.stage === 'collect' ? Camera : draft.stage === 'review' ? FileText : ScanLine
  const count = draft.files.length + (draft.files.length === 1 ? ' photo' : ' photos')
  const stage = { collect: 'Add or reorder photos', crop: 'Crop photos', read: 'Read text', review: 'Review text' }[draft.stage]
  return <section className="scan-draft-card" aria-label="Scan draft">
    <div className="scan-draft-summary">
      <Icon size={19} aria-hidden="true" />
      <div><strong>{draft.lecture ? 'Lecture scan draft' : 'Scan draft'}</strong>
        <p>{count} · {stage}</p>
        {note && <p className="scan-draft-note">{note}</p>}
        {failed && <p role="alert">Draft storage unavailable. Keep this tab open.</p>}
      </div>
    </div>
    <div className="scan-draft-actions">
      <button type="button" className="button primary" onClick={onResume}>Resume scan</button>
      <button type="button" className="button secondary" aria-label="Discard scan draft" onClick={onDiscard}>Discard</button>
    </div>
  </section>
}
