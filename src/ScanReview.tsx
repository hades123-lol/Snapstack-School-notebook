import { useEffect, useRef, useState } from 'react'
import { Camera, Crop, ImagePlus, ScanLine, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react'
import { groupScanParts, partsToText, type ScanPart } from './scanLayout'
import { recognizePhotos, type TextResult } from './recognize'
import { Scanner } from './Scanner'
import type { ReviewDraft } from './scanDraft'
import { ScanTable } from './ScanTable'
import { advancedScanAvailable, readAdvancedScan } from './advancedScan'
import { Modal } from './ui'

export function ScanSource({ photo, name }: { photo?: Blob; name: string }) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
    if (!photo) { setUrl(''); return }
    const src = URL.createObjectURL(photo)
    setUrl(src)
    return () => URL.revokeObjectURL(src)
  }, [photo])
  return <figure className="review-source">
    <figcaption>{name}</figcaption>
    {url && !failed ? <img src={url} alt="Original scan" onError={() => setFailed(true)} /> :
      <p className="help">{failed ? 'Image preview unavailable.' : 'Opening image…'}</p>}
  </figure>
}

export function ScanReview({ files, lecture = false, newNote = false, initial, onChange, onAdd, onClose }: {
  files: File[]; lecture?: boolean; newNote?: boolean; initial: ReviewDraft; onChange: (files: File[], text: ReviewDraft) => void; onAdd: (pages: TextResult[]) => void; onClose: () => void
}) {
  const [index, setIndex] = useState(initial.index)
  const [drafts, setDrafts] = useState(initial.parts)
  const [photos, setPhotos] = useState(files)
  const [adjust, setAdjust] = useState<File[]>()
  const [candidate, setCandidate] = useState<{ photo: File; parts: ScanPart[]; advanced?: boolean }>()
  const [status, setStatus] = useState('')
  const [reading, setReading] = useState(false)
  const [readingOnline, setReadingOnline] = useState(false)
  const [confirmUpload, setConfirmUpload] = useState(false)
  const [connection, setConnection] = useState(navigator.onLine)
  const [available, setAvailable] = useState<boolean>()
  const job = useRef<AbortController>(null)
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const draft = drafts[index]
  const photo = photos[index]

  useEffect(() => () => job.current?.abort(), [])

  useEffect(() => {
    const sync = () => setConnection(navigator.onLine)
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    return () => {
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
    }
  }, [])

  useEffect(() => {
    if (!connection) return
    const controller = new AbortController()
    void advancedScanAvailable(controller.signal).then(value => {
      if (!controller.signal.aborted) setAvailable(value)
    }).catch(() => { if (!controller.signal.aborted) setAvailable(false) })
    return () => controller.abort()
  }, [connection])

  async function runAdvanced() {
    setConfirmUpload(false)
    const controller = new AbortController()
    job.current = controller
    setReading(true)
    setReadingOnline(true)
    setStatus('')
    try {
      const parts = await readAdvancedScan(photo, controller.signal)
      if (controller.signal.aborted) return
      if (parts.length) setCandidate({ photo, parts, advanced: true })
      else setStatus('Advanced Scan found no readable text. Your current text is still here.')
    } catch (error) {
      if (!controller.signal.aborted) setStatus(error instanceof Error ? error.message : 'Advanced Scan could not finish.')
    } finally {
      if (!controller.signal.aborted) {
        setReading(false)
        setReadingOnline(false)
      }
    }
  }

  async function rerun(source: File, thorough = false, forceTable = false) {
    const controller = new AbortController()
    job.current = controller
    setReading(true)
    setCandidate(undefined)
    setStatus('')
    try {
      const [result] = await recognizePhotos([source], { signal: controller.signal, thorough, forceTable, progress: () => {} })
      if (controller.signal.aborted) return
      if (forceTable && !result?.parts.some(part => part.style === 'table')) {
        setStatus('Could not find aligned rows and columns. Your current text is still here.')
        return
      }
      if (result?.parts.length) setCandidate({ photo: source, parts: result.parts })
      else setStatus('No readable text this time. Your current text is still here.')
    } catch {
      if (!controller.signal.aborted) setStatus('This photo could not be read. Your current text is still here.')
    } finally {
      if (!controller.signal.aborted) setReading(false)
    }
  }

  function changeSlide(next: number) {
    setIndex(next)
    setConfirmUpload(false)
    setStatus('')
    onChange(photos, { parts: drafts, index: next })
  }
  function update(parts: ScanPart[], replacement?: File) {
    const text = drafts.map((page, i) => i === index ? parts : page)
    const nextPhotos = replacement ? photos.map((item, i) => i === index ? replacement : item) : photos
    setDrafts(text)
    setPhotos(nextPhotos)
    onChange(nextPhotos, { parts: text, index })
  }
  const pages = drafts.flatMap((draft, position) => {
    const parts = groupScanParts(draft.flatMap(block => block.text.trim() ? [{ ...block, text: block.style === 'table' ? block.text : block.text.trim() }] : []))
    if (!parts.length) return []
    if (lecture) parts.unshift({ style: 'heading', text: 'Slide ' + (position + 1) })
    return [{ text: partsToText(parts), parts, unreadable: false }]
  })

  if (adjust) return <Scanner files={adjust} replacing={false} correcting onClose={() => setAdjust(undefined)}
    onPage={(blob, name) => rerun(new File([blob], name + '.jpg', { type: blob.type }))} />

  return <Modal title={lecture ? "Review lecture text" : "Review scan"} onClose={onClose} wide>
    <div className="modal-body feature-fields">
      <p className="help">Check the text against the photo. You can fix words before saving.</p>
      {files.length > 1 && <div className="review-navigation">
        <button className="icon-button bordered" aria-label="Previous photo" disabled={reading || !!candidate || index === 0} onClick={() => changeSlide(index - 1)}><ChevronLeft size={18} /></button>
        <span>{lecture ? "Slide" : "Photo"} {index + 1} of {files.length}</span>
        <button className="icon-button bordered" aria-label="Next photo" disabled={reading || !!candidate || index === files.length - 1} onClick={() => changeSlide(index + 1)}><ChevronRight size={18} /></button>
      </div>}
      <div className="review-columns">
        <div className="review-image-tools">
          <ScanSource photo={photo} name={photo.name} />
          <div className="scan-corrections">
            <button className="button secondary" disabled={reading || !!candidate} onClick={() => setAdjust([photo])}><Crop size={16} /> Crop or rotate</button>
            <button className="button secondary" disabled={reading || !!candidate} onClick={() => camera.current?.click()}><Camera size={16} /> Retake photo</button>
            <button className="button secondary" disabled={reading || !!candidate} onClick={() => gallery.current?.click()}><ImagePlus size={16} /> Replace photo</button>
            <button className="button secondary" disabled={reading || !!candidate} onClick={() => void rerun(photo, true)}><ScanLine size={16} /> Enhanced scan</button>
            <button className="button secondary" disabled={reading || !!candidate} onClick={() => void rerun(photo, true, true)}>Read as table</button>
          </div>
          <div className="advanced-scan-panel">
            <button type="button" className="button secondary" disabled={reading || !!candidate || !connection || available !== true}
              onClick={() => setConfirmUpload(true)}>Try Advanced Scan</button>
            <p className="help">{!connection ? 'Connect to Wi-Fi or mobile data.' :
              available === false ? 'Advanced Scan is unavailable right now.' :
              'Online layout recognition for tables and lists.'}</p>
            {confirmUpload && <div className="scan-candidate" role="group" aria-label="Confirm photo upload">
              <p>Send this photo to Microsoft Azure to read the text and layout?</p>
              <div className="button-row">
                <button type="button" className="button secondary" onClick={() => setConfirmUpload(false)}>Cancel</button>
                <button type="button" className="button primary" disabled={!connection || reading} onClick={() => void runAdvanced()}>Send photo &amp; scan</button>
              </div>
            </div>}
            {readingOnline && <button type="button" className="button secondary" onClick={() => {
              job.current?.abort()
              setReadingOnline(false)
              setReading(false)
              setStatus('Advanced Scan canceled. Your current text is still here.')
            }}>Cancel online scan</button>}
          </div>
          <input ref={camera} type="file" accept="image/*" capture="environment" aria-label="Retake this slide" hidden onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) setAdjust([file])
          }} />
          <input ref={gallery} type="file" accept="image/*" aria-label="Replace this slide" hidden onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) setAdjust([file])
          }} />
        </div>
        <div className="review-fields">
          {(reading || status) && <p className="help" role="status">{readingOnline ? 'Reading this photo online…' : reading ? 'Reading this photo…' : status}</p>}
          {candidate && <section className="scan-candidate" aria-label="Newly scanned text">
            <strong>{candidate.advanced ? 'Advanced Scan result' : 'Newly scanned text'}</strong>
            {candidate.parts.map((part, i) => part.style === 'table' ? <ScanTable key={i} text={part.text} /> :
              <p key={i}>{partsToText([part])}</p>)}
            <div className="button-row">
              <button className="button secondary" onClick={() => setCandidate(undefined)}>Keep current text</button>
              <button className="button primary" onClick={() => {
                update(candidate.parts, candidate.photo)
                setCandidate(undefined)
                setStatus('Text replaced for this photo.')
              }}>Use new text</button>
            </div>
          </section>}
          {!draft.length && <p className="help">No readable text. You can type it in using Add text.</p>}
          {draft.map((part, partIndex) => <div className="review-part" key={partIndex}>
            <div className="review-part-tools">
              <select aria-label={'Format for text ' + (partIndex + 1)} value={part.style}
                onChange={event => update(draft.map((item, i) => i === partIndex ? { ...item, style: event.target.value as ScanPart['style'] } : item))}>
                <option value="text">Text</option><option value="heading">Heading</option><option value="bullet">Bullet</option><option value="table">Table</option>
              </select>
              <button className="icon-button" aria-label={'Remove text ' + (partIndex + 1)} onClick={() => update(draft.filter((_, i) => i !== partIndex))}><X size={15} /></button>
            </div>
            {!!part.checks?.length && <p className="ocr-check">Check against the photo <strong>{[...new Set(part.checks)].join(', ')}</strong></p>}
            {part.style === 'table' && <><ScanTable text={part.text} /><span className="table-edit-label">Edit rows · Use tabs between cells</span></>}
            <textarea aria-label={'Scan text ' + (partIndex + 1)} rows={Math.min(8, Math.max(2, part.text.split('\n').length + 1))} value={part.text}
              onChange={event => update(draft.map((item, i) => i === partIndex ? { ...item, text: event.target.value, checks: item.checks?.filter(word => event.target.value.includes(word)) } : item))} />
          </div>)}
          <button className="button secondary" onClick={() => update([...draft, { style: 'text', text: '' }])}><Plus size={15} /> Add text</button>
        </div>
      </div>
    </div>
    <footer className="modal-footer">
      <button className="button secondary" onClick={onClose}>Save draft &amp; exit</button>
      <button className="button primary" disabled={reading || !!candidate || !pages.length} onClick={() => onAdd(pages)}>{newNote ? 'Save as new note' : 'Add text to note'}</button>
    </footer>
  </Modal>
}
