import { useEffect, useState } from 'react'
import { Clipboard, FileText, ScanText } from 'lucide-react'
import { readScan } from './storage'
import { Modal } from './ui'
import { ScanSource } from './ScanReview'
import { recognizePhotos, type TextResult } from './recognize'
import { groupScanParts, plainTextParts, type ScanPart } from './scanLayout'
import type { ScanBlock } from './model'

export function Ocr({ scan, onClose, onInsert }: { scan: ScanBlock; onClose: () => void; onInsert: (parts: ScanPart[]) => void }) {
  const [status, setStatus] = useState('Preparing text recognition…')
  const [result, setResult] = useState<string>()
  const [original, setOriginal] = useState<TextResult>()
  const [source, setSource] = useState<Blob>()
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [clipboardError, setClipboardError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    void readScan(scan.file).then(image => {
      if (!signal.aborted) setSource(image)
      return recognizePhotos([image], {
        signal,
        progress: (_index, percent) => {
          if (percent !== null) setStatus('Reading scan… ' + percent + '%')
        },
      })
    }).then(([photo]) => {
      if (signal.aborted) return
      setOriginal(photo)
      setResult(photo && !photo.unreadable ? photo.text : '')
    }).catch(() => {
      if (!signal.aborted) setError('The text could not be read. Try a clearer scan with printed English text.')
    })
    return () => controller.abort()
  }, [scan.file])
  return <Modal title="Read text from scan" onClose={onClose} wide>
    <div className="modal-body">
      <p className="help">Review the text before using it. Text recognition works best on clear, printed English.</p>
      {error ? <p className="error-message" role="alert">{error}</p> : result === undefined ?
        <div className="loading-result" role="status"><ScanText size={22} />{status}</div> :
        <div className="review-columns">
          <ScanSource photo={source} name={scan.name || 'Original scan'} />
          <textarea aria-label="Recognized text" className="ocr-result" value={result}
            placeholder="No text found. You can type here or try another scan." onChange={event => setResult(event.target.value)} />
        </div>}
      {!!original?.parts.some(part => part.checks?.length) && <p className="ocr-check">Check against the photo <strong>
        {[...new Set(original.parts.flatMap(part => part.checks ?? []))].join(', ')}
      </strong></p>}
      {clipboardError && <p className="error-message" role="status">Clipboard unavailable. You can select the text to copy it or add it to your note.</p>}
    </div>
    <footer className="modal-footer">
      <button className="button secondary" disabled={!result?.trim()} onClick={async () => {
        if (!result) return
        try { await navigator.clipboard.writeText(result); setCopied(true) }
        catch { setClipboardError(true) }
      }}><Clipboard size={15} />{copied ? 'Copied' : 'Copy text'}</button>
      <button className="button primary" disabled={!result?.trim()} onClick={() => {
        if (result?.trim()) onInsert(result === original?.text ? original.parts : groupScanParts(plainTextParts(result)))
      }}>
        <FileText size={15} /> Add to note
      </button>
    </footer>
  </Modal>
}





