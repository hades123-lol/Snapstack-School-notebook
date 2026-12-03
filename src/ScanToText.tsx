import { useEffect, useEffectEvent, useState } from 'react'
import { ImagePlus, LoaderCircle } from 'lucide-react'
import { recognizePhotos, type TextResult } from './recognize'
import { Modal } from './ui'
import { ScanReview } from './ScanReview'

export function ScanToText({ files, review, lecture = false, newNote = false, onInsert, onPictures, onClose }: {
  files: File[]
  review: boolean
  lecture?: boolean
  newNote?: boolean
  onInsert: (pages: TextResult[]) => void
  onPictures: (files: File[]) => void
  onClose: () => void
}) {
  const [status, setStatus] = useState('Preparing text recognition…')
  const [progressValue, setProgressValue] = useState<number>()
  const [failed, setFailed] = useState<File[]>([])
  const [message, setMessage] = useState('')
  const [reviewResults, setReviewResults] = useState<TextResult[]>()
  const finish = useEffectEvent((pages: TextResult[], unread: File[]) => {
    if (pages.length) onInsert(pages)
    if (!unread.length) { onClose(); return }
    setFailed(unread)
    setMessage(pages.length
      ? 'The readable text was added. Snapstack couldn’t read these photos.'
      : 'Snapstack couldn’t find readable text. Try a closer, sharper photo of the slide.')
  })
  useEffect(() => {
    const controller = new AbortController()
    void recognizePhotos(files, {
      signal: controller.signal,
      progress: (index, percent) => {
        setStatus('Reading photo ' + (index + 1) + ' of ' + files.length)
        setProgressValue(percent === null ? undefined : (index * 100 + percent) / files.length)
      },
    }).then(results => {
      if (controller.signal.aborted) return
      if (review) { setReviewResults(results); return }
      finish(results.filter(result => !result.unreadable),
        results.flatMap((result, index) => result.unreadable ? [files[index]] : []))

    }).catch(() => {
      if (controller.signal.aborted) return
      setFailed(files)
      setMessage('Text recognition could not finish. Try again or add the photos to your note.')
    })
    return () => controller.abort()
  }, [files, review])

  if (reviewResults) return <ScanReview files={files} results={reviewResults} lecture={lecture} newNote={newNote} onAdd={onInsert} onClose={onClose} />

  return <Modal title={lecture ? "Reading lecture slides" : "Scan to text"} onClose={onClose}>
    <div className="modal-body">
      {message ? <>
        <p className="help" role="status">{message}</p>
        {failed.length > 1 && <ul className="unread-photos">{failed.map((file, index) => <li key={index}>{file.name}</li>)}</ul>}
      </> : <>
        <p className="help">{review ? 'You can check and edit the text before adding it.' : newNote ? 'Readable text will be saved in a new note.' : 'Readable text will go into this note.'}</p>
        <div className="scan-progress-heading">
          <div className="loading-result" role="status"><LoaderCircle size={19} className="save-spinner" />{status}</div>
          {progressValue !== undefined && <span>{Math.round(progressValue)}%</span>}
        </div>
        <progress className="scan-progress" aria-label="Text recognition progress" max={100} value={progressValue} />
      </>}
    </div>
    <footer className="modal-footer">
      <button className="button secondary" onClick={onClose}>{message ? 'Close' : 'Cancel'}</button>
      {failed.length > 0 && <button className="button primary" onClick={() => onPictures(failed)}><ImagePlus size={16} /> Add as {failed.length === 1 ? 'picture' : 'pictures'}</button>}
    </footer>
  </Modal>
}




