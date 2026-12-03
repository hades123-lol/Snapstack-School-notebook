import { useEffect, useRef, useState } from 'react'
import { id } from './model'
import { loadDraft, writeDraft, type ScanDraft } from './scanDraft'

export function useScanDraft() {
  const current = useRef<ScanDraft | undefined>(undefined)
  const version = useRef<string | undefined>(undefined)
  const pending = useRef(Promise.resolve())
  const lastWrite = useRef<Promise<void> | undefined>(undefined)
  const [draft, setDraft] = useState<ScanDraft>()
  const [status, setStatus] = useState<'loading' | 'saving' | 'saved' | 'error'>('loading')

  useEffect(() => {
    let alive = true
    void loadDraft().then(saved => {
      if (!alive) return
      current.current = saved
      version.current = saved?.version
      setDraft(saved)
      setStatus('saved')
    }).catch(() => { if (alive) setStatus('error') })
    return () => { alive = false }
  }, [])

  function change(value?: ScanDraft) {
    const next = value && { ...value, version: id() }
    const previous = current.current
    current.current = next
    setDraft(next)
    setStatus('saving')
    const write = pending.current.then(async () => {
      await writeDraft(version.current, next)
      version.current = next?.version
    })
    lastWrite.current = write
    pending.current = write.catch(() => {})
    void write.then(() => { if (current.current === next) setStatus('saved') },
      () => {
        if (current.current !== next) return
        if (!next) { current.current = previous; setDraft(previous) }
        setStatus('error')
      })
    return write
  }

  return { current, draft, status, change, lastWrite }
}
