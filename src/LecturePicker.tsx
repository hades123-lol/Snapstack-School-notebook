import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { ArrowDown, ArrowUp, Camera, ImagePlus, ScanLine, X } from 'lucide-react'
import { id } from './model'
import { Modal } from './ui'

type SlidePhoto = { id: string; file: File }

function SlideThumbnail({ file }: { file: File }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const source = URL.createObjectURL(file)
    setUrl(source)
    return () => URL.revokeObjectURL(source)
  }, [file])
  return <div className="lecture-thumb">{url && <img src={url} alt="" loading="lazy" />}</div>
}

export function LecturePicker({ onClose, onFiles, initialFiles = [], onChange }: {
  onClose: () => void; onFiles: (files: File[]) => void; initialFiles?: File[]; onChange: (files: File[]) => void
}) {
  const [slides, setSlides] = useState<SlidePhoto[]>(() => initialFiles.map(file => ({ id: id(), file })))
  const [announcement, setAnnouncement] = useState('')
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)

  function update(next: SlidePhoto[]) {
    setSlides(next)
    onChange(next.map(slide => slide.file))
  }

  function add(event: ChangeEvent<HTMLInputElement>) {
    const photos = Array.from(event.currentTarget.files ?? [], file => ({ id: id(), file }))
    event.currentTarget.value = ''
    if (!photos.length) return
    update([...slides, ...photos])
    setAnnouncement(photos.length + (photos.length === 1 ? ' photo added.' : ' photos added.'))
  }

  function move(index: number, step: -1 | 1) {
    const next = index + step
    if (next < 0 || next >= slides.length) return
    const updated = [...slides]
    ;[updated[index], updated[next]] = [updated[next], updated[index]]
    update(updated)
    setAnnouncement('Photo moved to slide ' + (next + 1) + '.')
  }

  return <Modal title="Scan an entire lecture" onClose={onClose}>
    <div className="modal-body">
      <p className="help">Take photos one at a time or add several from your gallery. Put them in slide order. You can crop each photo before scanning.</p>
      <div className="choice-grid">
        <button type="button" className="choice-button" onClick={() => camera.current?.click()}><Camera size={23} /> Take a photo</button>
        <button type="button" className="choice-button" onClick={() => gallery.current?.click()}><ImagePlus size={23} /> Choose images</button>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" aria-label="Take lecture photo" hidden onChange={add} />
      <input ref={gallery} type="file" accept="image/*" multiple aria-label="Choose lecture photos" hidden onChange={add} />
      <div className="lecture-feedback" role="status">{slides.length ? slides.length + (slides.length === 1 ? ' photo queued.' : ' photos queued.') + ' ' + announcement : ''}</div>
      {slides.length > 0 && <ol className="lecture-slides" aria-label="Lecture slides">
        {slides.map((slide, index) => <li key={slide.id}>
          <SlideThumbnail file={slide.file} />
          <div className="lecture-slide-name"><strong>Slide {index + 1}</strong><span>{slide.file.name}</span></div>
          <div className="lecture-slide-actions">
            <button type="button" className="icon-button" aria-label={'Move slide ' + (index + 1) + ' earlier'} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={16} /></button>
            <button type="button" className="icon-button" aria-label={'Move slide ' + (index + 1) + ' later'} disabled={index === slides.length - 1} onClick={() => move(index, 1)}><ArrowDown size={16} /></button>
            <button type="button" className="icon-button" aria-label={'Remove slide ' + (index + 1)} onClick={() => {
              update(slides.filter(photo => photo.id !== slide.id))
              setAnnouncement('Slide ' + (index + 1) + ' removed.')
            }}><X size={16} /></button>
          </div>
        </li>)}
      </ol>}
    </div>
    <footer className="modal-footer">
      <button type="button" className="button secondary" onClick={onClose}>{slides.length ? 'Save draft & exit' : 'Cancel'}</button>
      <button type="button" className="button primary" onClick={() => onFiles(slides.map(slide => slide.file))} disabled={!slides.length}><ScanLine size={16} /> Continue to crop</button>
    </footer>
  </Modal>
}
