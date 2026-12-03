import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export const asset = (file: string) => import.meta.env.BASE_URL + file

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
