import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export const asset = (file: string) => import.meta.env.BASE_URL + file

export function StartupIntro({ onFinish }: { onFinish: () => void }) {
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(onFinish, reduced ? 180 : 840)
    window.addEventListener('pointerdown', onFinish, { once: true })
    window.addEventListener('keydown', onFinish, { once: true })
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointerdown', onFinish)
      window.removeEventListener('keydown', onFinish)
    }
  }, [onFinish])
  return <div className="startup-intro" aria-hidden="true">
    <div className="startup-mark"><img src={asset('icon.svg')} alt="" /></div>
    <span className="startup-name">Snapstack</span>
  </div>
}

export function Modal({ title, onClose, children, wide = false }: {
  title: string; onClose: () => void; children: ReactNode; wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={ref} className={'modal' + (wide ? ' modal-wide' : '')} aria-label={title}
    onCancel={event => { event.preventDefault(); onClose() }}>
    <header className="modal-header"><h2>{title}</h2>
      <button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={20} /></button>
    </header>
    {children}
  </dialog>
}
