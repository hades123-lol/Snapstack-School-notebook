import { useEffect, useEffectEvent, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { recognizePhotos } from './recognize'
import { Modal, ScanSteps } from './ui'
import { getScanMode } from './scanMode'
import { partsToText } from './scanLayout'
import { ScanReview } from './ScanReview'
import type { ReviewDraft } from './scanDraft'
import type { TextResult } from './recognize'

function plainText(result: TextResult): TextResult {
  const parts = result.parts.map(part => part.style === 'table'
    ? { ...part, style: 'text' as const, text: part.text.split('\n').map(row => row.split('\t').join('  ').trim()).join('\n') } : part)
  return { ...result, parts, text: partsToText(parts) }
}

export function ScanToText({ files, lecture = false, newNote = false, autoAdd = false, initial, onReview, onInsert, onClose }: {
  files: File[]
  lecture?: boolean
  newNote?: boolean
  initial?: ReviewDraft
  autoAdd?: boolean
  onReview: (files: File[], text: ReviewDraft) => void
  onInsert: (pages: TextResult[]) => void
  onClose: () => void
}) {
  const [status, setStatus] = useState('Preparing text recognition…')
  const [progress, setProgress] = useState<number>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const checkpoint = useEffectEvent((results: TextResult[]) => onReview(files, { parts: results.map(result => result.parts), index: 0, quality: results.map(result => result.quality), tips: results.map(result => result.tips ?? []) }))

  const addReadText = useEffectEvent((results: TextResult[]) => onInsert(results))

  useEffect(() => {
    if (initial) return
    const controller = new AbortController()
    const mode = getScanMode()
    void recognizePhotos(files, {
      signal: controller.signal,
      forceTable: mode === 'table',
      progress: (index, percent) => {
        setStatus('Reading photo ' + (index + 1) + ' of ' + files.length)
        setProgress(percent === null ? undefined : (index * 100 + percent) / files.length)
      },
    }).then(found => {
      const results = mode === 'text' ? found.map(plainText) : found
      if (controller.signal.aborted) return
      if (autoAdd && results.length && results.every(result => !result.unreadable && result.parts.every(part => !part.checks?.length))) addReadText(results)
      else checkpoint(results)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [files, initial, attempt, autoAdd])

  if (initial) return <ScanReview files={files} initial={initial} onChange={onReview}
    lecture={lecture} newNote={newNote} onAdd={onInsert} onClose={onClose} />

  return <Modal title="Scan" onClose={onClose}>
    <div className="modal-body">
      <ScanSteps step={3} />
      {failed ? <p className="help" role="alert">Text recognition couldn’t finish. Your photos are still in the draft.</p> : <>
        <div className="scan-progress-heading">
          <div className="loading-result" role="status"><LoaderCircle size={19} className="save-spinner" />{status}</div>
          {progress !== undefined && <span>{Math.round(progress)}%</span>}
        </div>
        <progress className="scan-progress" aria-label="Text recognition progress" max={100} value={progress} />
      </>}
    </div>
    <footer className="modal-footer">
      <button className="button secondary" onClick={onClose}>Save draft &amp; exit</button>
      {failed && <button className="button primary" onClick={() => {
        setStatus('Preparing text recognition…')
        setProgress(undefined)
        setFailed(false)
        setAttempt(attempt + 1)
      }}>Try again</button>}
    </footer>
  </Modal>
}
