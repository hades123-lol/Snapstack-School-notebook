import { useEffect, useRef, useState } from 'react'
import { Check, Camera, Crop, ImagePlus, Lightbulb, ScanLine, ChevronDown, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react'
import { groupScanParts, partsToText, type ScanPart } from './scanLayout'
import { recognizePhotos, type ScanQuality, type TextResult } from './recognize'
import { Scanner } from './Scanner'
import type { ReviewDraft } from './scanDraft'
import { ScanTable } from './ScanTable'
import { advancedScanReady, readAdvancedScan, type AdvancedScanProgress } from './advancedScan'
import { Modal, ScanSteps, Select } from './ui'
import { loadSpeller, suggestWords } from './spell'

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

function ScanProgress({ progress }: { progress: AdvancedScanProgress }) {
  const label = progress.phase === 'download' ? 'Downloading files…' :
    progress.phase === 'prepare' ? 'Checking scanner files…' :
      progress.phase === 'setup' ? 'Starting the scanner…' : 'Reading text on this device…'
  return <div className="advanced-scan-progress">
    <div className="advanced-scan-progress-label" role="status">
      <span>{label}</span>
      {progress.phase === 'download' && <span>{progress.completed} of {progress.total} ready</span>}
    </div>
    {progress.phase === 'download' ?
      <progress aria-label="Scanner files downloaded" max={progress.total} value={progress.completed} /> :
      <div className="advanced-scan-active" aria-hidden="true"><span /></div>}
  </div>
}


function CheckWord({ word, left, onApply, onKeep }: {
  word: string; left: number; onApply: (value: string, all: boolean) => void; onKeep: () => void
}) {
  const [options, setOptions] = useState<string[]>([])
  const [own, setOwn] = useState('')
  const [all, setAll] = useState(false)
  useEffect(() => {
    let alive = true
    setOptions([]); setOwn('')
    void loadSpeller().then(speller => { if (alive) setOptions(suggestWords(speller, word)) }).catch(() => {})
    return () => { alive = false }
  }, [word])
  return <section className="check-word" aria-label="Check a word">
    <p className="check-label">Maybe you meant{left > 1 ? ' · ' + left + ' to check' : ''}</p>
    <div className="check-chips">
      {options.map((option, i) => <button key={option} type="button" className={i === 0 ? 'first' : ''} onClick={() => onApply(option, all)}>{option}</button>)}
      <button type="button" className="keep" onClick={onKeep}>Keep “{word}”</button>
    </div>
    <p className="check-label">Or type your own</p>
    <form className="check-own" onSubmit={event => { event.preventDefault(); if (own.trim()) onApply(own.trim(), all) }}>
      <input value={own} onChange={event => setOwn(event.target.value)} placeholder="Type the correct word" aria-label="Type the correct word" maxLength={60} autoComplete="off" />
      <button className="button primary" type="submit" disabled={!own.trim()}>Use</button>
    </form>
    <label className="check-all"><input type="checkbox" checked={all} onChange={event => setAll(event.target.checked)} /> Replace all “{word}” in this scan</label>
  </section>
}

function CheckPreview({ draft, word }: { draft: ScanPart[]; word?: string }) {
  const mark = (text: string) => {
    if (!word || !text.includes(word)) return text
    const pieces = text.split(word)
    return pieces.flatMap((piece, i) => i ? [<mark key={i}>{word}</mark>, piece] : [piece])
  }
  return <div className="check-preview" aria-label="Scanned text preview">
    {draft.map((part, i) => part.style === 'table' ? <ScanTable key={i} text={part.text} /> :
      <div key={i} className={'cp-' + part.style}>{part.text.split('\n').map((line, j) => <p key={j}>{mark(line)}</p>)}</div>)}
    {!draft.length && <p className="help">No readable text.</p>}
  </div>
}

export function ScanReview({ files, lecture = false, newNote = false, initial, onChange, onAdd, onClose }: {
  files: File[]; lecture?: boolean; newNote?: boolean; initial: ReviewDraft; onChange: (files: File[], text: ReviewDraft) => void; onAdd: (pages: TextResult[]) => void; onClose: () => void
}) {
  const [index, setIndex] = useState(initial.index)
  const [drafts, setDrafts] = useState(initial.parts)
  const [photos, setPhotos] = useState(files)
  const [quality, setQuality] = useState(initial.quality ?? [])
  const [tips, setTips] = useState(initial.tips ?? [])
  const [adjust, setAdjust] = useState<File[]>()
  const [candidate, setCandidate] = useState<{ photo: File; parts: ScanPart[]; advanced?: boolean; quality?: ScanQuality; tips?: string[] }>()
  const [status, setStatus] = useState('')
  const [reading, setReading] = useState(false)
  const [progress, setProgress] = useState<AdvancedScanProgress>()
  const [advancedMessage, setAdvancedMessage] = useState('')
  const [connection, setConnection] = useState(navigator.onLine)
  const [downloaded, setDownloaded] = useState(false)
  const [kept, setKept] = useState<string[]>([])
  const job = useRef<AbortController>(null)
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const result = useRef<HTMLElement>(null)
  const advancedButton = useRef<HTMLButtonElement>(null)
  const wide = useRef(window.matchMedia('(min-width: 980px)').matches).current
  const draft = drafts[index]
  const doubts = [...new Set(draft.flatMap(part => part.checks ?? []))].filter(word => !kept.includes(word) && draft.some(part => part.text.includes(word)))
  const photo = photos[index]

  useEffect(() => () => job.current?.abort(), [])
  useEffect(() => {
    if (candidate) result.current?.focus()
  }, [candidate])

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
    let alive = true
    void advancedScanReady().then(ready => { if (alive) setDownloaded(ready) }).catch(() => {})
    return () => { alive = false }
  }, [])

  async function runAdvanced() {
    const controller = new AbortController()
    job.current = controller
    setReading(true)
    setProgress({ phase: 'prepare' })
    setAdvancedMessage('')
    setStatus('')
    try {
      const parts = await readAdvancedScan(photo, controller.signal, state => {
        setProgress(state)
        setDownloaded(state.phase !== 'download')
      })
      if (controller.signal.aborted) return
      if (parts.length) setCandidate({ photo, parts, advanced: true })
      else setAdvancedMessage('No readable text found. Try cropping closer to the text.')
    } catch (error) {
      if (!controller.signal.aborted) setAdvancedMessage(!navigator.onLine
        ? 'If the download was interrupted, reconnect and try again.'
        : error instanceof Error && error.name === 'TimeoutError'
          ? 'Advanced Scan took too long. Tap the button to try again.'
          : 'Advanced Scan could not finish. Tap the button to try again.')
    } finally {
      if (!controller.signal.aborted) {
        setReading(false)
        setProgress(undefined)
      }
    }
  }

  async function rerun(source: File, thorough = false, forceTable = false) {
    const controller = new AbortController()
    job.current = controller
    setReading(true)
    setCandidate(undefined)
    setStatus('')
    setAdvancedMessage('')
    try {
      const [result] = await recognizePhotos([source], { signal: controller.signal, thorough, forceTable, progress: () => {} })
      if (controller.signal.aborted) return
      if (forceTable && !result?.parts.some(part => part.style === 'table')) {
        setStatus('Could not find aligned rows and columns. Your current text is still here.')
        return
      }
      if (result?.parts.length) setCandidate({ photo: source, parts: result.parts, quality: result.quality, tips: result.tips })
      else setStatus('No readable text this time. Your current text is still here.')
    } catch {
      if (!controller.signal.aborted) setStatus('This photo could not be read. Your current text is still here.')
    } finally {
      if (!controller.signal.aborted) setReading(false)
    }
  }

  function changeSlide(next: number) {
    setIndex(next)
    setStatus('')
    setAdvancedMessage('')
    onChange(photos, { parts: drafts, index: next, quality, tips })
  }
  function update(parts: ScanPart[], replacement?: File, info?: { quality?: ScanQuality; tips?: string[] }) {
    let nextQuality = quality, nextTips = tips
    if (info) {
      nextQuality = drafts.map((_, i) => i === index ? info.quality : quality[i])
      nextTips = drafts.map((_, i) => i === index ? info.tips ?? [] : tips[i] ?? [])
      setQuality(nextQuality)
      setTips(nextTips)
    }
    const text = drafts.map((page, i) => i === index ? parts : page)
    const nextPhotos = replacement ? photos.map((item, i) => i === index ? replacement : item) : photos
    setDrafts(text)
    setPhotos(nextPhotos)
    onChange(nextPhotos, { parts: text, index, quality: nextQuality, tips: nextTips })
  }
  function applyWord(word: string, value: string, all: boolean) {
    let done = false
    update(draft.map(part => {
      const checks = part.checks?.filter(item => item !== word)
      if (!part.text.includes(word) || (done && !all)) return { ...part, checks }
      done = true
      return { ...part, checks, text: all ? part.text.split(word).join(value) : part.text.replace(word, () => value) }
    }))
  }
  const pages = drafts.flatMap((draft, position) => {
    const parts = groupScanParts(draft.flatMap(block => block.text.trim() ? [{ ...block, text: block.style === 'table' ? block.text : block.text.trim() }] : []))
    if (!parts.length) return []
    if (lecture) parts.unshift({ style: 'heading', text: 'Slide ' + (position + 1) })
    return [{ text: partsToText(parts), parts, unreadable: false }]
  })

  if (adjust) return <Scanner files={adjust} replacing={false} correcting onClose={() => setAdjust(undefined)}
    onPage={(blob, name) => rerun(new File([blob], name + '.jpg', { type: blob.type }))} />

  return <Modal title="Check text" onClose={onClose} wide>
    <div className="modal-body feature-fields scan-review-body">
      <ScanSteps step={3} />
      {files.length > 1 && <div className="review-navigation">
        <button className="icon-button bordered" aria-label="Previous photo" disabled={reading || !!candidate || index === 0} onClick={() => changeSlide(index - 1)}><ChevronLeft size={18} /></button>
        <span>{lecture ? "Slide" : "Photo"} {index + 1} of {files.length}</span>
        <button className="icon-button bordered" aria-label="Next photo" disabled={reading || !!candidate || index === files.length - 1} onClick={() => changeSlide(index + 1)}><ChevronRight size={18} /></button>
      </div>}
      <CheckPreview draft={draft} word={doubts[0]} />
      {doubts[0] && <CheckWord word={doubts[0]} left={doubts.length}
        onApply={(value, all) => applyWord(doubts[0], value, all)} onKeep={() => setKept([...kept, doubts[0]])} />}
      <section className="advanced-scan-panel" aria-label="Advanced Scan">
        <div className="advanced-scan-icon"><ScanLine size={21} aria-hidden="true" /></div>
        <div className="advanced-scan-copy">
          <h3>Advanced Scan</h3>
          <p className="help">{downloaded ? 'Advanced Scan is ready offline.' :
            connection ? 'One-time download of about 58 MB. Photos stay on your device.' :
              'Connect to Wi-Fi or mobile data for the first download.'}</p>
        </div>
        <button ref={advancedButton} type="button" className="button secondary advanced-scan-start"
          disabled={reading || !!candidate || (!downloaded && !connection)}
          onClick={() => void runAdvanced()}>{downloaded ? 'Try Advanced Scan' : 'Download & scan'}</button>
        {progress && <div className="advanced-scan-running">
          <ScanProgress progress={progress} />
          <button type="button" className="button secondary" onClick={() => {
            job.current?.abort()
            setProgress(undefined)
            setReading(false)
            setAdvancedMessage('Scan canceled. Your edits are still here.')
            requestAnimationFrame(() => advancedButton.current?.focus({ preventScroll: true }))
          }}>Cancel scan</button>
        </div>}
        {advancedMessage && <p className="help advanced-scan-message" role="status">{advancedMessage}</p>}
      </section>
      {candidate && <section className="scan-candidate" aria-label="Newly scanned text" tabIndex={-1} ref={result}>
        <h3>{candidate.advanced ? 'Advanced Scan result' : 'Newly scanned text'}</h3>
        <div className="scan-candidate-preview" tabIndex={0} role="region" aria-label="New scan preview">
          {candidate.parts.map((part, i) => part.style === 'table' ? <ScanTable key={i} text={part.text} /> :
            <p key={i}>{partsToText([part])}</p>)}
        </div>
        <div className="button-row">
          <button className="button secondary" onClick={() => setCandidate(undefined)}>Keep current text</button>
          <button className="button primary" onClick={() => {
            update(candidate.parts, candidate.photo, { quality: candidate.quality, tips: candidate.tips })
            setCandidate(undefined)
            setStatus('Text replaced for this photo.')
          }}>Use new text</button>
        </div>
      </section>}
      <div className="review-columns">
        <details className="review-fold review-image-tools" open={wide}>
          <summary>Source photo</summary>
          <h3>Source photo</h3>
          <ScanSource photo={photo} name={photo.name} />
          <details className="scan-photo-tools">
            <summary>Photo & scan tools <ChevronDown size={16} aria-hidden="true" /></summary>
            <div className="scan-corrections">
              <button className="button secondary" disabled={reading || !!candidate} onClick={() => setAdjust([photo])}><Crop size={16} /> Crop or rotate</button>
              <button className="button secondary" disabled={reading || !!candidate} onClick={() => camera.current?.click()}><Camera size={16} /> Retake photo</button>
              <button className="button secondary" disabled={reading || !!candidate} onClick={() => gallery.current?.click()}><ImagePlus size={16} /> Replace photo</button>
              <button className="button secondary" disabled={reading || !!candidate} onClick={() => void rerun(photo, true)}><ScanLine size={16} /> Enhanced scan</button>
              <button className="button secondary" disabled={reading || !!candidate} onClick={() => void rerun(photo, true, true)}>Read as table</button>
            </div>
          </details>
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
        </details>
        <details className="review-fold review-fields" open={wide}>
          <summary>Edit text</summary>
          <h3>Current text</h3>
          {quality[index] && <div className={'scan-quality q-' + quality[index]} role="status">
            <strong>{quality[index] === 'good' ? 'Clear read' : quality[index] === 'fair' ? 'Mostly clear' : 'Hard to read'}</strong>
            {!!tips[index]?.length && <ul>{tips[index].map(tip => <li key={tip}><Lightbulb size={14} aria-hidden="true" />{tip}</li>)}</ul>}
          </div>}
          {((reading && !progress) || status) && <p className="help" role="status">{reading ? 'Reading this photo…' : status}</p>}
          {!draft.length && <p className="help">No readable text. You can type it in using Add text.</p>}
          {draft.map((part, partIndex) => <div className="review-part" key={partIndex}>
            <div className="review-part-tools">
              <Select compact label={'Format for text ' + (partIndex + 1)} value={part.style}
                onChange={value => update(draft.map((item, i) => i === partIndex ? { ...item, style: value } : item))}
                options={[
                  { value: 'text', label: 'Text' }, { value: 'heading', label: 'Heading' }, { value: 'subheading', label: 'Subheading' },
                  { value: 'bullet', label: 'Bullet' }, { value: 'numbered', label: 'Numbered' }, { value: 'check', label: 'Checklist' }, { value: 'table', label: 'Table' },
                ]} />
              <button className="icon-button" aria-label={'Remove text ' + (partIndex + 1)} onClick={() => update(draft.filter((_, i) => i !== partIndex))}><X size={15} /></button>
            </div>
            {part.style === 'table' && <><ScanTable text={part.text} /><span className="table-edit-label">Edit rows · Use tabs between cells</span></>}
            <textarea aria-label={'Scan text ' + (partIndex + 1)} rows={Math.min(8, Math.max(2, part.text.split('\n').length + 1))} value={part.text}
              onChange={event => update(draft.map((item, i) => i === partIndex ? { ...item, text: event.target.value, checks: item.checks?.filter(word => event.target.value.includes(word)) } : item))} />
          </div>)}
          <button className="button secondary" onClick={() => update([...draft, { style: 'text', text: '' }])}><Plus size={15} /> Add text</button>
        </details>
      </div>
    </div>
    <footer className="modal-footer scan-review-footer">
      <button className="button secondary d-only" onClick={onClose}>Save draft &amp; exit</button>
      <button className="button secondary m-only" disabled={reading || !!candidate} onClick={() => camera.current?.click()}>Retake</button>
      <button className="button primary" disabled={reading || !!candidate || !pages.length} onClick={() => onAdd(pages)}>{newNote ? 'Save as new note' : 'Add to note'}</button>
    </footer>
  </Modal>
}
