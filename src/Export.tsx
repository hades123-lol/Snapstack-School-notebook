import { useEffect, useState } from 'react'
import { Check, Download, FileText, Share2 } from 'lucide-react'
import { titleOf, type Note, type Subject } from './model'
import { Modal } from './ui'
import type { PdfOptions } from './pdf'

function filename(name: string) {
  const safe = name.trim().replace(/\.pdf$/i, '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/, '')
  return (safe || 'Snapstack notes') + '.pdf'
}

function sizeOf(bytes: number) {
  if (bytes < 1024) return bytes + ' bytes'
  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
  return bytes < 1024 ** 2 ? number.format(bytes / 1024) + ' KB' : number.format(bytes / 1024 ** 2) + ' MB'
}

export function Export({ notes, subjects, current, onClose }: { notes: Note[]; subjects: Subject[]; current?: Note; onClose: () => void }) {
  const initialSelection = current ? [current.id] : notes.map(note => note.id)
  const [selection, setSelection] = useState(initialSelection)
  const [name, setName] = useState(current ? titleOf(current) : 'Snapstack notes')
  const [paper, setPaper] = useState<PdfOptions['paper']>('a4')
  const [smaller, setSmaller] = useState(false)
  const [busy, setBusy] = useState(false)
  const [document, setDocument] = useState<{ url: string; blob: Blob }>()
  const [error, setError] = useState('')
  const [shareError, setShareError] = useState('')
  const [previews, setPreviews] = useState<string[]>([])
  const [pageTotal, setPageTotal] = useState(0)

  useEffect(() => {
    if (!document) return
    return () => URL.revokeObjectURL(document.url)
  }, [document])

  const rebuild = () => {
    setDocument(undefined)
    setPreviews([])
    setPageTotal(0)
    setError('')
    setShareError('')
  }

  const generate = async () => {
    setBusy(true)
    rebuild()
    try {
      const { exportPdf } = await import('./pdf')
      const result = await exportPdf(selection.flatMap(id => notes.find(note => note.id === id) ?? []), subjects, { paper, smaller })
      try {
        const { renderPreview } = await import('./preview-pdf')
        await renderPreview(result, setPreviews, setPageTotal)
      } catch {
        setError('Inline preview is unavailable. Open the PDF to check it before saving.')
      }
      setDocument({ url: URL.createObjectURL(result), blob: result })
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'This PDF could not be created.')
    } finally {
      setBusy(false)
    }
  }

  const file = document ? new File([document.blob], filename(name), { type: 'application/pdf' }) : undefined
  const supportsShare = file && navigator.canShare?.({ files: [file] })

  return <Modal title="Export PDF" onClose={() => { if (!busy) onClose() }} wide>
    <div className="modal-body export-body">
      <div className="export-settings">
        <label className="field">File name<input value={name} onChange={event => setName(event.target.value)} /></label>
        <div className="export-options">
          <label className="field">Paper size<select disabled={busy} value={paper} onChange={event => { setPaper(event.target.value as PdfOptions['paper']); rebuild() }}>
            <option value="a4">A4</option><option value="letter">Letter</option>
          </select></label>
          <label className="field">Image quality<select disabled={busy} value={smaller ? 'smaller' : 'clear'} onChange={event => { setSmaller(event.target.value === 'smaller'); rebuild() }}>
            <option value="clear">Clear</option><option value="smaller">Smaller file</option>
          </select></label>
        </div>
        <fieldset className="export-notes"><legend>Notes to include</legend>
          {notes.map(note => <label key={note.id}><input type="checkbox" disabled={busy} checked={selection.includes(note.id)}
            onChange={event => { setSelection(event.target.checked ? [...selection, note.id] : selection.filter(id => id !== note.id)); rebuild() }} />
            <span>{titleOf(note)}</span></label>)}
        </fieldset>
      </div>
      <div className="pdf-preview" aria-label="PDF preview">
        {pageTotal > 0 ? previews.map((source, index) => <img key={index} src={source} alt={'PDF page ' + (index + 1)} />) :
          <div className="pdf-placeholder"><FileText size={32} /><span>{busy ? 'Building PDF preview…' : 'PDF preview'}</span></div>}
      </div>
      {document && <div className="file-ready" role="status"><Check size={16} /> <span title={new Intl.NumberFormat().format(document.blob.size) + ' bytes'}>{sizeOf(document.blob.size)}</span>
        {pageTotal > 0 && (' · ' + pageTotal + (pageTotal === 1 ? ' page' : ' pages'))}
        <a href={document.url} target="_blank" rel="noreferrer">Open PDF</a></div>}
      {error && <p className="error-message" role="alert">{error}</p>}
      {shareError && <p className="error-message" role="alert">{shareError}</p>}
    </div>
    <footer className="modal-footer">
      {!document ? <button className="button primary" disabled={!selection.length || busy} onClick={generate}>
        <FileText size={16} /> {busy ? 'Creating…' : 'Preview PDF'}
      </button> : <>
        {supportsShare && <button className="button secondary" onClick={async () => {
          if (!file) return
          try { await navigator.share({ files: [file] }) }
          catch (problem) { if (!(problem instanceof DOMException && problem.name === 'AbortError')) setShareError('Sharing is unavailable. Download the PDF instead.') }
        }}><Share2 size={15} /> Share</button>}
        <a className="button primary" href={document.url} download={filename(name)}><Download size={16} /> Download PDF</a>
      </>}
    </footer>
  </Modal>
}

