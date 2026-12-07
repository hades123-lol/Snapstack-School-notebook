import { useEffect, useEffectEvent, useRef, useState, type PointerEvent } from 'react'
import { Camera, Check, ChevronDown, Crop, ImagePlus, RotateCcw, RotateCw, ScanLine, Wand2, WifiOff } from 'lucide-react'
import { drawRotated, fullPage, loadImage, processPage, type Filter, type Point } from './image'
import type { CropDraft } from './scanDraft'
import { Modal, ScanSteps } from './ui'
import { getScanMode, setScanMode, type ScanMode } from './scanMode'
import { inkBounds } from './scanPrep'
import { getSettings } from './settings'

export function ScanPicker({ onClose, onFiles, single, toText, newNote = false, onLecture }: {
  onClose: () => void; onFiles: (files: File[], review: boolean) => void; single: boolean; toText: boolean; newNote?: boolean; onLecture?: () => void
}) {
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const [review, setReview] = useState(() => getSettings().reviewScan)
  return <Modal title={single ? 'Replace scanned page' : toText ? 'Scan' : 'Add pictures'} onClose={onClose}>
    <div className="modal-body">
      {toText && <ScanSteps step={1} />}
      <div className="choice-grid">
        <button className="choice-button" onClick={() => camera.current?.click()}><Camera size={23} /> Take a photo</button>
        <button className="choice-button" onClick={() => gallery.current?.click()}><ImagePlus size={23} /> Choose images</button>
      </div>
      {toText && <label className="review-toggle"><input type="checkbox" checked={review} onChange={event => setReview(event.target.checked)} /> Review text before adding</label>}
      {onLecture && <button type="button" className="button secondary lecture-entry" onClick={onLecture}><ScanLine size={18} /><span><strong>Scan an entire lecture</strong><small>Capture and reorder slides before scanning</small></span></button>}
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={event => {
        if (event.target.files?.length) onFiles(Array.from(event.target.files), review)
      }} />
      <input ref={gallery} type="file" accept="image/*" multiple={!single} hidden onChange={event => {
        if (event.target.files?.length) onFiles(Array.from(event.target.files), review)
      }} />
    </div>
  </Modal>
}

type ScannerProps = { files: File[]; onClose: () => void; closeLabel?: string } & (
  { onPrepared: (files: File[]) => void; crop?: CropDraft; onCrop?: (crop: CropDraft) => void; onPage?: never; replacing?: never; correcting?: never } |
  { onPage: (blob: Blob, name: string) => Promise<void>; onPrepared?: never; crop?: never; onCrop?: never; replacing: boolean; correcting?: boolean }
)

export function Scanner({ files, onPage, onClose, onPrepared, crop, onCrop, closeLabel, replacing, correcting = false }: ScannerProps) {
  const [prepared, setPrepared] = useState<File[]>(() => crop?.prepared ?? [])
  const [index, setIndex] = useState(prepared.length)
  const [image, setImage] = useState<HTMLImageElement>()
  const [rotation, setRotation] = useState(crop?.rotation ?? 0)
  const [filter, setFilter] = useState<Filter>(crop?.filter ?? (onPrepared ? 'original' : getSettings().scanFilter))
  const [points, setPoints] = useState(() => crop?.points ?? fullPage())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const view = useRef<HTMLCanvasElement>(null)
  const bounds = useRef<HTMLDivElement>(null)
  const file = files[index]
  const checkpoint = useEffectEvent((value: CropDraft) => onCrop?.(value))
  useEffect(() => {
    const timer = window.setTimeout(() => checkpoint({ prepared, rotation, filter, points }), 180)
    return () => window.clearTimeout(timer)
  }, [prepared, rotation, filter, points])

  function close() {
    onCrop?.({ prepared, rotation, filter, points })
    onClose()
  }

  useEffect(() => {
    let current = true
    loadImage(file).then(result => { if (current) setImage(result) })
      .catch(problem => { if (current) setError(problem.message) })
    return () => { current = false }
  }, [file])

  useEffect(() => {
    if (!image || !view.current) return
    const { surface } = drawRotated(image, rotation, 960)
    view.current.width = surface.width
    view.current.height = surface.height
    view.current.getContext('2d')?.drawImage(surface, 0, 0)
  }, [image, rotation])

  const move = (corner: number, x: number, y: number) => {
    const limits = (value: number) => Math.max(0, Math.min(1, value))
    setPoints(current => current.map((point, i) => i === corner ? { x: limits(x), y: limits(y) } : point))
  }
  const track = (event: PointerEvent, corner: number) => {
    const rect = bounds.current?.getBoundingClientRect()
    if (rect) move(corner, (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height)
  }
  const [fitNote, setFitNote] = useState('')
  const [mode, setMode] = useState<ScanMode>(getScanMode)
  const autoFit = () => {
    const surface = view.current
    const box = surface && inkBounds(surface)
    if (!box) { setFitNote('Could not find the text. Drag the corners yourself.'); return }
    const pad = 0.025
    const x0 = Math.max(0, box.x0 - pad), y0 = Math.max(0, box.y0 - pad), x1 = Math.min(1, box.x1 + pad), y1 = Math.min(1, box.y1 + pad)
    if ((x1 - x0) * (y1 - y0) > 0.96) { setFitNote('The text already fills the page.'); return }
    setPoints([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }])
    setFitNote('Fitted to the text. Drag a corner to fine-tune.')
  }
  const next = () => {
    if (index + 1 >= files.length) { onClose(); return }
    setImage(undefined)
    setRotation(0)
    setFilter(onPrepared ? 'original' : getSettings().scanFilter)
    setPoints(fullPage())
    setError('')
    setIndex(index + 1)
  }
  function preparePage(photo: File) {
    const ready = [...prepared, photo]
    if (ready.length === files.length) {
      onPrepared?.(ready)
    } else {
      setPrepared(ready)
      next()
    }
  }

  const save = async () => {
    if (!image || busy) return
    setBusy(true)
    setError('')
    try {
      const name = file.name.replace(/\.[^.]+$/, '')
      if (onPrepared) {
        const unchanged = rotation % 4 === 0 && filter === 'original'
          && fullPage().every((point, index) => point.x === points[index].x && point.y === points[index].y)
        if (unchanged) preparePage(file)
        else {
          const blob = await processPage(image, rotation, points, filter, 2400)
          preparePage(new File([blob], name + '.jpg', { type: blob.type }))
        }
      } else {
        const blob = await processPage(image, rotation, points, filter, correcting ? 2400 : undefined)
        await onPage(blob, name)
        next()
      }
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The scan could not be saved.')
    } finally {
      setBusy(false)
    }
  }
  return <Modal title={onPrepared ? 'Scan' : correcting ? 'Crop or rotate photo' : replacing ? 'Edit scanned page' : 'Adjust scan'} onClose={() => { if (!busy) close() }} wide>
    <div className="modal-body scanner-body">
      {onPrepared && <ScanSteps step={2} />}
      <div className="scan-meta"><ScanLine size={15} /> Page {index + 1} of {files.length}<span>{file.name}</span></div>
      <div className="crop-stage">
        {image ? <div className="crop-bounds" ref={bounds}>
          <canvas ref={view} className={'crop-image filter-' + filter} aria-label="Scan preview" />
          <svg className="crop-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <polygon points={points.map(point => (point.x * 100) + ',' + (point.y * 100)).join(' ')} />
          </svg>
          {points.map((point, corner) => <button key={corner} type="button" className="crop-handle"
            style={{ left: (point.x * 100) + '%', top: (point.y * 100) + '%' }}
            aria-label={['Top left crop corner', 'Top right crop corner', 'Bottom right crop corner', 'Bottom left crop corner'][corner]}
            onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); track(event, corner) }}
            onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) track(event, corner) }}
            onKeyDown={event => {
              const delta: Record<string, Point> = { ArrowLeft: { x: -0.01, y: 0 }, ArrowRight: { x: 0.01, y: 0 }, ArrowUp: { x: 0, y: -0.01 }, ArrowDown: { x: 0, y: 0.01 } }
              const change = delta[event.key]
              if (change) { event.preventDefault(); move(corner, point.x + change.x, point.y + change.y) }
            }} />)}
        </div> : <p>{error ? 'Preview unavailable' : 'Opening image…'}</p>}
      </div>
      {onPrepared && <>
        <div className="segmented scan-mode" role="radiogroup" aria-label="What to read">
          {(['auto', 'text', 'table'] as const).map(value => <button key={value} type="button" role="radio" aria-checked={mode === value}
            className={mode === value ? 'selected' : ''} onClick={() => { setMode(value); setScanMode(value) }}>{{ auto: 'Auto', text: 'Text', table: 'Table' }[value]}</button>)}
        </div>
        <p className="scan-offline"><WifiOff size={14} /> Works offline</p>
      </>}
      <details className={'scan-tools' + (onPrepared ? '' : ' always')} open={!onPrepared}>
        {onPrepared && <summary>Adjust photo <ChevronDown size={16} aria-hidden="true" /></summary>}
      <div className="scan-options">
        <div className="segmented" aria-label="Image filter">
          {(['original', 'enhance', 'grayscale', 'bw'] as const).map(value => <button key={value} type="button" aria-pressed={filter === value}
            className={filter === value ? 'selected' : ''} onClick={() => setFilter(value)}>
            {{ original: 'Original', enhance: 'Document', grayscale: 'Gray', bw: 'B&W' }[value]}
          </button>)}
        </div>
        <div className="button-row">
          <button className="icon-button bordered" title="Rotate left" aria-label="Rotate left" onClick={() => { setRotation(rotation - 1); setPoints(fullPage()) }}><RotateCcw size={17} /></button>
          <button className="icon-button bordered" title="Rotate right" aria-label="Rotate right" onClick={() => { setRotation(rotation + 1); setPoints(fullPage()) }}><RotateCw size={17} /></button>
          <button className="icon-button bordered" title="Auto-fit to text" aria-label="Auto-fit crop to text" disabled={!image} onClick={autoFit}><Wand2 size={17} /></button>
          <button className="icon-button bordered" title="Reset crop" aria-label="Reset crop" onClick={() => setPoints(fullPage())}><Crop size={17} /></button>
        </div>
      </div>
      </details>
      {onPrepared && index < files.length - 1 && <button type="button" className="scan-use-originals" disabled={busy}
        onClick={() => onPrepared([...prepared, ...files.slice(index)])}>
        {index === 0 ? 'Scan all original photos' : 'Scan remaining original photos'}
      </button>}
      {fitNote && <p className="help" role="status">{fitNote}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
    </div>
    <footer className="modal-footer">
      {onPrepared ? <>
        <div className="scan-crop-footer">
          {closeLabel && <button type="button" className="button secondary" disabled={busy} onClick={close}>{closeLabel}</button>}
          <button className="button secondary" disabled={busy} onClick={() => preparePage(file)}>Use original</button>
        </div>
        <button className="button primary" disabled={!image || busy} onClick={save}><Crop size={16} />
          {busy ? 'Preparing photo…' : index === files.length - 1 ? 'Read text' : 'Apply crop'}
        </button>
      </> : <>
      <button className="button secondary" disabled={busy} onClick={next}>{files.length > 1 ? 'Skip page' : 'Cancel'}</button>
      <button className="button primary" disabled={!image || busy} onClick={save}><Check size={16} />{busy ? (correcting ? 'Reading photo…' : 'Saving…') : correcting ? 'Read this photo' : replacing ? 'Save scan' : 'Add to note'}</button>
      </>}
    </footer>
  </Modal>
}


