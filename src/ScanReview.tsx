import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react'
import { partsToText, type ScanPart } from './scanLayout'
import type { TextResult } from './recognize'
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

export function ScanReview({ files, results, lecture = false, newNote = false, onAdd, onClose }: {
  files: File[]; results: TextResult[]; lecture?: boolean; newNote?: boolean; onAdd: (pages: TextResult[]) => void; onClose: () => void
}) {
  const [index, setIndex] = useState(0)
  const [drafts, setDrafts] = useState(() => results.map(result => result.parts))
  const draft = drafts[index]
  const update = (parts: ScanPart[]) => setDrafts(previous => previous.map((page, i) => i === index ? parts : page))
  const pages = drafts.flatMap((draft, position) => {
    const parts = draft.flatMap(block => block.text.trim() ? [{ ...block, text: block.text.trim() }] : [])
    if (!parts.length) return []
    if (lecture) parts.unshift({ style: 'heading', text: 'Slide ' + (position + 1) })
    return [{ text: partsToText(parts), parts, unreadable: false }]
  })

  return <Modal title={lecture ? "Review lecture text" : "Review scan"} onClose={onClose} wide>
    <div className="modal-body feature-fields">
      <p className="help">Check the text against the photo. You can fix words before saving.</p>
      {files.length > 1 && <div className="review-navigation">
        <button className="icon-button bordered" aria-label="Previous photo" disabled={index === 0} onClick={() => setIndex(index - 1)}><ChevronLeft size={18} /></button>
        <span>{lecture ? "Slide" : "Photo"} {index + 1} of {files.length}</span>
        <button className="icon-button bordered" aria-label="Next photo" disabled={index === files.length - 1} onClick={() => setIndex(index + 1)}><ChevronRight size={18} /></button>
      </div>}
      <div className="review-columns">
        <ScanSource photo={files[index]} name={files[index].name} />
        <div className="review-fields">
          {!draft.length && <p className="help">No readable text. You can type it in using Add text.</p>}
          {draft.map((part, partIndex) => <div className="review-part" key={partIndex}>
            <div className="review-part-tools">
              <select aria-label={'Format for text ' + (partIndex + 1)} value={part.style}
                onChange={event => update(draft.map((item, i) => i === partIndex ? { ...item, style: event.target.value as ScanPart['style'] } : item))}>
                <option value="text">Text</option><option value="heading">Heading</option><option value="bullet">Bullet</option>
              </select>
              <button className="icon-button" aria-label={'Remove text ' + (partIndex + 1)} onClick={() => update(draft.filter((_, i) => i !== partIndex))}><X size={15} /></button>
            </div>
            <textarea aria-label={'Scan text ' + (partIndex + 1)} rows={2} value={part.text}
              onChange={event => update(draft.map((item, i) => i === partIndex ? { ...item, text: event.target.value } : item))} />
          </div>)}
          <button className="button secondary" onClick={() => update([...draft, { style: 'text', text: '' }])}><Plus size={15} /> Add text</button>
        </div>
      </div>
    </div>
    <footer className="modal-footer">
      <button className="button secondary" onClick={onClose}>Cancel</button>
      <button className="button primary" disabled={!pages.length} onClick={() => { onAdd(pages); onClose() }}>{newNote ? 'Save as new note' : 'Add text to note'}</button>
    </footer>
  </Modal>
}
