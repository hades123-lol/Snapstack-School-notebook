import { useEffect, useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { makeBackup } from './backup'
import type { Library } from './model'
import { Modal } from './ui'
import { updateSettings } from './settings'

export function BackupDialog({ library, onImport, onClose }: {
  library: Library; onImport: (file: File) => Promise<void>; onClose: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState('')
  const [url, setUrl] = useState('')
  useEffect(() => { if (url) return () => URL.revokeObjectURL(url) }, [url])

  async function run(label: string, action: () => Promise<void>) {
    if (busy) return
    setBusy(label)
    setError('')
    setFeedback('')
    try { await action() }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not complete the backup action.') }
    finally { setBusy('') }
  }

  return <Modal title="Notebook backup" onClose={() => { if (!busy) onClose() }}>
    <div className="modal-body feature-fields">
      <p className="help">Saves your notes, photos and flashcards in one file. Importing adds copies.</p>
      <div className="button-row backup-actions">
        {url ? <a className="button primary" href={url} download={'snapstack-backup-' + new Date().toISOString().slice(0, 10) + '.json'} onClick={() => updateSettings({ lastBackup: Date.now() })}><Download size={16} /> Download backup</a> :
          <button className="button primary" disabled={!!busy} onClick={() => void run('Creating backup…', async () => setUrl(URL.createObjectURL(await makeBackup(library))))}>
            <Download size={16} /> Prepare backup
          </button>}
        <button className="button secondary" disabled={!!busy} onClick={() => input.current?.click()}><Upload size={16} /> Import backup</button>
      </div>
      <input ref={input} type="file" accept=".json,application/json" aria-label="Select backup file" hidden
        onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) void run('Restoring notebook…', async () => {
            await onImport(file)
            setUrl('')
            setFeedback('Backup restored to this device.')
          })
        }} />
      {busy && <p className="help" role="status">{busy}</p>}
      {feedback && <p className="help" role="status">{feedback}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
    </div>
  </Modal>
}
