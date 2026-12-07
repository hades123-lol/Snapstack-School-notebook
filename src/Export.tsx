import { useEffect, useState } from 'react'
import { Check, Download, FileText, Share2 } from 'lucide-react'
import { titleOf, type Flashcard, type Note, type Subject } from './model'
import { Modal, Select } from './ui'
import type { PdfOptions } from './pdf'
import { buildFiles, deliver, formatInfo, safeName, type FileFormat } from './exportFormats'

function filename(name: string) { return safeName(name.replace(/\.pdf$/i, '')) + '.pdf' }

function sizeOf(bytes: number) {
  if (bytes < 1024) return bytes + ' bytes'
  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
  return bytes < 1024 ** 2 ? number.format(bytes / 1024) + ' KB' : number.format(bytes / 1024 ** 2) + ' MB'
}

export function Export({ notes, subjects, cards, current, onClose }: { notes: Note[]; subjects: Subject[]; cards: Flashcard[]; current?: Note; onClose: () => void }) {
  const initialSelection = current ? [current.id] : notes.map(note => note.id)
  const [selection, setSelection] = useState(initialSelection)
  const [reviewer, setReviewer] = useState(false)
  const [reviewSubject, setReviewSubject] = useState(current?.subjectId ?? '')
  const visibleNotes = reviewer && reviewSubject ? notes.filter(note => note.subjectId === reviewSubject) : notes
  const selectedNotes = visibleNotes.filter(note => selection.includes(note.id))
  const [name, setName] = useState(current ? titleOf(current) : 'Snapstack notes')
  const [paper, setPaper] = useState<PdfOptions['paper']>('a4')
  const [smaller, setSmaller] = useState(false)
  const [busy, setBusy] = useState(false)
  const [document, setDocument] = useState<{ url: string; blob: Blob }>()
  const [error, setError] = useState('')
  const [shareError, setShareError] = useState('')
  const [previews, setPreviews] = useState<string[]>([])
  const [pageTotal, setPageTotal] = useState(0)
  const [format, setFormat] = useState<FileFormat>('pdf')
  const [sent, setSent] = useState('')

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

  function selectReviewSubject(subjectId: string) {
    setReviewSubject(subjectId)
    setSelection(notes.filter(note => !subjectId || note.subjectId === subjectId).map(note => note.id))
    const subject = subjects.find(item => item.id === subjectId)
    setName(subject ? subject.name + ' reviewer' : 'Snapstack reviewer')
    rebuild()
  }

  const generate = async () => {
    setBusy(true)
    rebuild()
    try {
      const { exportPdf } = await import('./pdf')
      const included = reviewer ? selectedNotes : selection.flatMap(id => notes.find(note => note.id === id) ?? [])
      const result = await exportPdf(included, subjects, {
        paper, smaller, reviewer: reviewer ? { title: name.trim() || 'Snapstack reviewer', cards } : undefined,
      })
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

  async function makeFile() {
    setBusy(true); setError(''); setSent('')
    try {
      const files = await buildFiles(format, selection.flatMap(id => notes.find(note => note.id === id) ?? []), subjects, name)
      setSent(await deliver(files, name, formatInfo[format].mime) === 'saved' ? 'Saved to downloads' : 'Sent')
    } catch (problem) {
      if (!(problem instanceof DOMException && problem.name === 'AbortError')) setError(problem instanceof Error ? problem.message : 'The file could not be made.')
    } finally { setBusy(false) }
  }
  const isPdf = format === 'pdf'

  return <Modal title="Export" onClose={() => { if (!busy) onClose() }} wide>
    <div className="modal-body export-body">
      <div className="export-settings">
        <div className="field">File type<Select label="File type" disabled={busy} value={format}
          options={(Object.keys(formatInfo) as FileFormat[]).map(key => ({ value: key, label: formatInfo[key].label + ' (.' + formatInfo[key].ext + ')', hint: formatInfo[key].hint }))}
          onChange={value => { setFormat(value as FileFormat); setSent(''); setError(''); if (value !== 'pdf' && reviewer) { setReviewer(false); setSelection(initialSelection); setName(current ? titleOf(current) : 'Snapstack notes') } }} /></div>
        {isPdf && <div className="field">PDF type<Select label="PDF type" disabled={busy} value={reviewer ? 'reviewer' : 'notes'}
          options={[{ value: 'notes', label: 'Notes PDF', hint: 'Your notes with formatting and scans' }, { value: 'reviewer', label: 'Reviewer PDF', hint: 'Key points and practice questions' }]}
          onChange={value => {
          const next = value === 'reviewer'
          setReviewer(next)
          if (next) selectReviewSubject(reviewSubject)
          else {
            setSelection(initialSelection)
            setName(current ? titleOf(current) : 'Snapstack notes')
            rebuild()
          }
        }} /></div>}
        <label className="field export-field">File name<input value={name} disabled={busy} onChange={event => { setName(event.target.value); if (reviewer) rebuild() }} /></label>
        {isPdf && <div className="export-options">
          <div className="field">Paper size<Select label="Paper size" disabled={busy} value={paper} options={[{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'Letter' }]}
            onChange={value => { setPaper(value as PdfOptions['paper']); rebuild() }} /></div>
          {!reviewer && <div className="field">Image quality<Select label="Image quality" disabled={busy} value={smaller ? 'smaller' : 'clear'}
            options={[{ value: 'clear', label: 'Clear' }, { value: 'smaller', label: 'Smaller file' }]}
            onChange={value => { setSmaller(value === 'smaller'); rebuild() }} /></div>}
        </div>}
        {isPdf && reviewer && <div className="field export-field">Subject<Select label="Subject" disabled={busy} value={reviewSubject} onChange={selectReviewSubject}
          options={[{ value: '', label: 'All subjects' }, ...subjects.map(subject => ({ value: subject.id, label: subject.name }))]} /></div>}
        <fieldset className="export-notes"><legend>Notes to include</legend>
          {!visibleNotes.length && <p className="help">No notes in this subject.</p>}
          {visibleNotes.map(note => <label key={note.id}><input type="checkbox" disabled={busy} checked={selection.includes(note.id)}
            onChange={event => { setSelection(event.target.checked ? [...selection, note.id] : selection.filter(id => id !== note.id)); rebuild() }} />
            <span>{titleOf(note)}</span></label>)}
        </fieldset>
      </div>
      {isPdf && <div className="pdf-preview" aria-label="PDF preview">
        {pageTotal > 0 ? previews.map((source, index) => <img key={index} src={source} alt={'PDF page ' + (index + 1)} />) :
          <div className="pdf-placeholder"><FileText size={32} /><span>{busy ? 'Building PDF preview…' : 'PDF preview'}</span></div>}
      </div>}
      {sent && <div className="file-ready" role="status"><Check size={16} /> {sent}</div>}
      {isPdf && document && <div className="file-ready" role="status"><Check size={16} /> <span title={new Intl.NumberFormat().format(document.blob.size) + ' bytes'}>{sizeOf(document.blob.size)}</span>
        {pageTotal > 0 && (' · ' + pageTotal + (pageTotal === 1 ? ' page' : ' pages'))}
        <a href={document.url} target="_blank" rel="noreferrer">Open PDF</a></div>}
      {error && <p className="error-message" role="alert">{error}</p>}
      {shareError && <p className="error-message" role="alert">{shareError}</p>}
    </div>
    <footer className="modal-footer">
      {!isPdf ? <button className="button primary" disabled={!selection.length || busy} onClick={() => void makeFile()}>
        <Download size={16} /> {busy ? 'Creating…' : 'Create ' + formatInfo[format].label + ' file'}
      </button> : !document ? <button className="button primary" disabled={!selectedNotes.length || busy} onClick={generate}>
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

