import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, ChevronLeft, X } from 'lucide-react'

export const asset = (file: string) => import.meta.env.BASE_URL + file

export function StartupIntro({ onFinish, list = false }: { onFinish: () => void; list?: boolean }) {
  const [leaving, setLeaving] = useState(false)
  const [showList, setShowList] = useState(false)
  const finish = useCallback(() => setLeaving(true), [])
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timers: number[] = []
    if (reduced) timers.push(window.setTimeout(finish, 240))
    else if (list) { timers.push(window.setTimeout(() => setShowList(true), 1750)); timers.push(window.setTimeout(finish, 2500)) }
    else timers.push(window.setTimeout(finish, 2100))
    window.addEventListener('pointerdown', finish, { once: true })
    window.addEventListener('keydown', finish, { once: true })
    return () => {
      timers.forEach(window.clearTimeout)
      window.removeEventListener('pointerdown', finish)
      window.removeEventListener('keydown', finish)
    }
  }, [finish, list])
  useEffect(() => {
    if (!leaving) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(onFinish, reduced ? 0 : 420)
    return () => window.clearTimeout(timer)
  }, [leaving, onFinish])
  return <div className={'startup-intro' + (showList ? ' is-list' : '') + (leaving ? ' leaving' : '')} aria-hidden="true">
    <div className="si-logo">
      <div className="si-mark-wrap">
        <i className="si-dot" />
        <img className="si-mark" src={asset('icon.svg')} alt="" />
        <span className="si-name">Snapstack</span>
      </div>
    </div>
    {list && <div className="si-list">
      <h2>Notes</h2>
      <i /><i /><i />
    </div>}
  </div>
}

export function Modal({ title, onClose, children, wide = false }: {
  title: string; onClose: () => void; children: ReactNode; wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [closing, setClosing] = useState(false)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  const close = useCallback(() => {
    if (closing) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { onClose(); return }
    setClosing(true)
    window.setTimeout(onClose, 230)
  }, [closing, onClose])
  return <dialog ref={ref} className={'modal' + (wide ? ' modal-wide' : '') + (closing ? ' closing' : '')} aria-label={title}
    onCancel={event => { event.preventDefault(); close() }}
    onPointerDown={event => {
      if (event.target !== ref.current) return
      // Only a tap on the dimmed backdrop (outside the dialog box) closes it; blank space inside the page does not.
      const box = ref.current.getBoundingClientRect()
      const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
      if (outside) close()
    }}>
    <header className="modal-header">
      <button type="button" className="modal-back" aria-label="Back" onClick={close}><ChevronLeft size={22} /></button>
      <h2>{title}</h2>
      <button type="button" className="icon-button modal-x" aria-label="Close dialog" onClick={close}><X size={20} /></button>
    </header>
    {children}
  </dialog>
}

export type SelectOption<T extends string> = { value: T; label: string; hint?: string; dot?: string; icon?: ReactNode; style?: React.CSSProperties; disabled?: boolean }

/**
 * Glass dropdown that replaces the native <select>. Opens a listbox under the trigger,
 * flips above when there is no room, and becomes a bottom sheet on narrow screens.
 */
export function Select<T extends string>({ value, options, onChange, label, className = '', placeholder, icon, compact = false, disabled = false }: {
  value: T
  options: SelectOption<T>[]
  onChange: (value: T) => void
  label: string
  className?: string
  placeholder?: string
  icon?: ReactNode
  compact?: boolean
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const [place, setPlace] = useState<{ top?: number; bottom?: number; left: number; width: number; max: number; sheet: boolean }>()
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const typed = useRef({ text: '', at: 0 })
  const listId = useId()
  const selected = options.find(option => option.value === value)

  const measure = useCallback(() => {
    const el = button.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const sheet = window.innerWidth < 600
    const width = Math.max(rect.width, compact ? 190 : 210)
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8)
    const below = window.innerHeight - rect.bottom - 12
    const above = rect.top - 12
    const flip = below < 220 && above > below
    setPlace({
      sheet, left, width,
      top: flip ? undefined : rect.bottom + 6,
      bottom: flip ? window.innerHeight - rect.top + 6 : undefined,
      max: Math.max(160, Math.min(flip ? above : below, 360)),
    })
  }, [compact])

  useLayoutEffect(() => { if (open) measure() }, [open, measure])
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      const target = event.target as Node
      if (!panel.current?.contains(target) && !button.current?.contains(target)) setOpen(false)
    }
    const resize = () => measure()
    const scroll = (event: Event) => { if (!panel.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', resize)
    window.addEventListener('scroll', scroll, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('resize', resize)
      window.removeEventListener('scroll', scroll, true)
    }
  }, [open, measure])
  useEffect(() => {
    if (!open || !place) return
    panel.current?.focus({ preventScroll: true })
    panel.current?.querySelector('[data-cursor="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [open, place, cursor])

  function show() {
    setCursor(Math.max(0, options.findIndex(option => option.value === value)))
    setOpen(true)
  }
  function choose(index: number) {
    const option = options[index]
    if (!option || option.disabled) return
    onChange(option.value)
    setOpen(false)
    button.current?.focus()
  }
  function move(delta: number, from = cursor) {
    let next = from
    for (let i = 0; i < options.length; i++) {
      next = (next + delta + options.length) % options.length
      if (!options[next].disabled) break
    }
    setCursor(next)
  }
  function onKey(event: React.KeyboardEvent) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); button.current?.focus() }
    else if (event.key === 'ArrowDown') { event.preventDefault(); move(1) }
    else if (event.key === 'ArrowUp') { event.preventDefault(); move(-1) }
    else if (event.key === 'Home') { event.preventDefault(); setCursor(0) }
    else if (event.key === 'End') { event.preventDefault(); setCursor(options.length - 1) }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(cursor) }
    else if (event.key === 'Tab') setOpen(false)
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      const now = Date.now()
      typed.current.text = (now - typed.current.at > 700 ? '' : typed.current.text) + event.key.toLowerCase()
      typed.current.at = now
      const hit = options.findIndex(option => option.label.toLowerCase().startsWith(typed.current.text))
      if (hit >= 0) setCursor(hit)
    }
  }

  const host = button.current?.closest('dialog') ?? document.body
  return <>
    <button ref={button} type="button" className={'select-trigger ' + className + (open ? ' open' : '') + (compact ? ' compact' : '')}
      aria-label={label} disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
      onClick={() => open ? setOpen(false) : show()}
      onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); show() } }}>
      {selected?.dot ? <span className="select-dot" style={{ background: selected.dot }} /> : icon}
      <span className="select-value" style={selected?.style}>{selected?.label ?? placeholder ?? ''}</span>
      <ChevronDown size={15} className="select-chevron" />
    </button>
    {open && place && createPortal(<>
      {place.sheet && <div className="select-backdrop" onPointerDown={() => setOpen(false)} />}
      <div ref={panel} id={listId} role="listbox" tabIndex={-1} aria-label={label} className={'select-panel' + (place.sheet ? ' sheet' : '')}
        aria-activedescendant={listId + '-' + cursor} onKeyDown={onKey}
        style={place.sheet ? undefined : { top: place.top, bottom: place.bottom, left: place.left, minWidth: place.width, maxHeight: place.max }}>
        {place.sheet && <div className="select-sheet-title">{label}</div>}
        {options.map((option, index) => <div key={option.value} id={listId + '-' + index} role="option" aria-selected={option.value === value}
          aria-disabled={option.disabled || undefined} data-cursor={index === cursor}
          className={'select-option' + (option.value === value ? ' selected' : '') + (index === cursor ? ' cursor' : '')}
          onPointerEnter={() => setCursor(index)} onClick={() => choose(index)}>
          {option.dot ? <span className="select-dot" style={{ background: option.dot }} /> : option.icon}
          <span className="select-text"><span style={option.style}>{option.label}</span>{option.hint && <small>{option.hint}</small>}</span>
          {option.value === value && <Check size={16} className="select-check" />}
        </div>)}
      </div>
    </>, host)}
  </>
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (value: boolean) => void; label: string; hint?: string }) {
  return <label className="setting-row toggle-row">
    <span className="setting-text"><strong>{label}</strong>{hint && <small>{hint}</small>}</span>
    <span className="switch"><input type="checkbox" role="switch" checked={checked} onChange={event => onChange(event.target.checked)} /><i /></span>
  </label>
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string; icon?: ReactNode }[]; onChange: (value: T) => void; label: string
}) {
  return <div className="segmented segmented-glass" role="group" aria-label={label}>
    {options.map(option => <button key={option.value} type="button" aria-pressed={value === option.value}
      className={value === option.value ? 'selected' : ''} onClick={() => onChange(option.value)}>{option.icon}{option.label}</button>)}
  </div>
}

export type NavItem = { id: string; label: string; icon: ReactNode }

/** Capsule tabs with a glass lens that slides to the active tab, as in Sukli. */
export function NavLinks({ items, active, onPick, label }: { items: NavItem[]; active: string; onPick: (id: string) => void; label: string }) {
  const root = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const [box, setBox] = useState({ x: 0, w: 0 })
  useLayoutEffect(() => {
    const place = () => {
      const el = root.current?.querySelector<HTMLElement>('[aria-current="page"]')
      if (el) setBox({ x: el.offsetLeft, w: el.offsetWidth })
    }
    place()
    const frame = requestAnimationFrame(() => setReady(true))
    window.addEventListener('resize', place)
    void document.fonts?.ready.then(place)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', place) }
  }, [active])
  return <div ref={root} className={'nav-links' + (ready ? ' ready' : '')} role="group" aria-label={label}>
    <span className="nav-ind" style={{ transform: `translateX(${box.x}px)`, width: box.w }} aria-hidden="true" />
    {items.map(item => <button key={item.id} type="button" aria-current={active === item.id ? 'page' : undefined} onClick={() => onPick(item.id)}>{item.icon}{item.label}</button>)}
  </div>
}

/** Bottom dock for phones: three big targets and a lens that glides between them. */
export function Dock({ items, active, onPick, label }: { items: NavItem[]; active: string; onPick: (id: string) => void; label: string }) {
  const [ready, setReady] = useState(false)
  const [press, setPress] = useState(false)
  useEffect(() => { const frame = requestAnimationFrame(() => setReady(true)); return () => cancelAnimationFrame(frame) }, [])
  const index = Math.max(0, items.findIndex(item => item.id === active))
  return <nav className={'dock' + (ready ? ' ready' : '')} style={{ '--k': index, '--n': items.length } as React.CSSProperties} aria-label={label}>
    <span className={'dk' + (press ? ' press' : '')} aria-hidden="true" />
    {items.map(item => <button key={item.id} type="button" aria-current={active === item.id ? 'page' : undefined}
      onPointerDown={() => setPress(true)} onPointerUp={() => setPress(false)} onPointerLeave={() => setPress(false)} onClick={() => onPick(item.id)}>{item.icon}<span>{item.label}</span></button>)}
  </nav>
}

export function ScanSteps({ step }: { step: 1 | 2 | 3 }) {
  const names = ['Photo', 'Crop', 'Review']
  return <ol className="scan-steps" aria-label={'Step ' + step + ' of 3'}>
    {names.map((name, i) => <li key={name} className={i < step ? 'on' : ''} aria-current={i === step - 1 ? 'step' : undefined}><i /><span>{name}</span></li>)}
  </ol>
}
