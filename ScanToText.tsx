import { useEffect, useEffectEvent, useState } from 'react'
import { ImagePlus, LoaderCircle } from 'lucide-react'
import { recognizePhotos } from './recognize'
import { Modal } from './ui'

export function ScanToText({ files, onInsert, onPictures, onClose }: {
  files: File[]
  onInsert: (texts: string[]) => void
  onPictures: (files: File[]) => void
  onClose: () => void
}) {
  const [status, setStatus] = useState('Preparing text recognition…')
  const [progressValue, setProgressValue] = useState<number>()
  const [failed, setFailed] = useState<File[]>([])
  const [message, setMessage] = useState('')
  const finish = useEffectEvent((texts: string[], unread: File[]) => {
    if (texts.length) onInsert(texts)
    if (!unread.length) { onClose(); return }
    setFailed(unread)
    setMessage(texts.length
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
      if (!controller.signal.aborted) finish(
        results.filter(result => !result.unreadable).map(result => result.text),
        results.flatMap((result, index) => result.unreadable ? [files[index]] : []),
      )
    }).catch(() => {
      if (controller.signal.aborted) return
      setFailed(files)
      setMessage('Text recognition could not finish. Try again or add the photos to your note.')
    })
    return () => controller.abort()
  }, [files])

  return <Modal title="Scan to text" onClose={onClose}>
    <div className="modal-body">
      {message ? <>
        <p className="help" role="status">{message}</p>
        {failed.length > 1 && <ul className="unread-photos">{failed.map((file, index) => <li key={index}>{file.name}</li>)}</ul>}
      </> : <>
        <p className="help">Readable text will go straight into your note.</p>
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

