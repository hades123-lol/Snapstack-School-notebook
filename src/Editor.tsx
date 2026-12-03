import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, CalendarDays, ChevronDown, FileImage, FileText, Heading, Highlighter, List, ListChecks, Layers, MoreHorizontal, Pin, Plus, RotateCw, ScanLine, ScanText, Sparkles, Tag, Trash2, Type } from 'lucide-react'
import { longDate, titleOf, type Block, type Note, type ScanBlock, type Subject, type TextBlock, type TextStyle } from './model'
import { readScan } from './storage'

const textStyles = [
  { id: 'text', label: 'Text', icon: Type },
  { id: 'heading', label: 'Heading', icon: Heading },
  { id: 'bullet', label: 'Bullet list', icon: List },
  { id: 'check', label: 'Checklist', icon: ListChecks },
  { id: 'highlight', label: 'Highlight', icon: Highlighter },
] as const

export function Menu({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) ref.current?.removeAttribute('open')
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])
  return <details className="action-menu" ref={ref} onKeyDown={event => {
    if (event.key !== 'Escape' || !ref.current?.open) return
    event.preventDefault()
    ref.current.open = false
    ref.current.querySelector('summary')?.focus()
  }}>
    <summary className="icon-button" aria-label={label}><MoreHorizontal size={19} /></summary>
    <div className="menu-panel" onClick={() => ref.current?.removeAttribute('open')}>{children}</div>
  </details>
}

function useFittedTextarea(text: string, style?: TextStyle) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const area = ref.current
    if (!area) return
    const fit = () => {
      area.style.height = '0px'
      area.style.height = area.scrollHeight + 'px'
    }
    fit()
    const container = area.parentElement
    if (!container) return
    let width = container.clientWidth
    const observer = new ResizeObserver(() => {
      if (container.clientWidth === width) return
      width = container.clientWidth
      fit()
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [text, style])
  return ref
}

function TextEntry({ block, onText, onCheck, onFocus, onContinue }: {
  block: TextBlock
  onText: (value: string) => void
  onCheck: () => void
  onFocus: () => void
  onContinue: (start: number, end: number) => void
}) {
  const ref = useFittedTextarea(block.text, block.style)
  return <div className={'text-entry type-' + block.style + (block.checked && block.style === 'check' ? ' line-done' : '')}>
    {block.style === 'check' && <input type="checkbox" checked={Boolean(block.checked)} aria-label={'Mark complete: ' + (block.text || 'checklist item')} onChange={onCheck} />}
    {block.style === 'bullet' && <span className="note-bullet" aria-hidden />}
    <textarea ref={ref} data-block={block.id} rows={1} aria-label={block.style === 'text' ? 'Note text' : 'Note ' + block.style}
      placeholder={{ text: 'Start writing…', heading: 'Heading', bullet: 'List item', check: 'To-do item', highlight: 'Something to remember…' }[block.style]}
      value={block.text} onFocus={onFocus} onChange={event => onText(event.target.value)}
      onKeyDown={event => {
        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
        if (block.style === 'text' || block.style === 'highlight') return
        event.preventDefault()
        onContinue(event.currentTarget.selectionStart, event.currentTarget.selectionEnd)
      }} />
  </div>
}

function ScanThumbnail({ scan }: { scan: ScanBlock }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    let source: string | undefined
    setUrl('')
    setError(false)
    readScan(scan.file).then(blob => {
      if (!active) return
      source = URL.createObjectURL(blob)
      setUrl(source)
    }).catch(() => { if (active) setError(true) })
    return () => {
      active = false
      if (source) URL.revokeObjectURL(source)
    }
  }, [scan.file])
  return url ? <img src={url} alt={scan.name || 'Scanned page'} loading="lazy" /> :
    <div className="scan-thumbnail-empty"><FileImage size={22} /> {error ? 'Scan unavailable' : 'Opening scan…'}</div>
}

type EditorProps = {
  note: Note
  subjects: Subject[]
  active: string | null
  onFocus: (block: string) => void
  onChange: (patch: Partial<Note>) => void
  onBlock: (id: string, patch: Partial<TextBlock>) => void
  onContinue: (block: TextBlock, start: number, end: number) => void
  onAdd: (style?: TextStyle) => void
  onStyle: (style: TextStyle) => void
  onMove: (id: string, delta: number) => void
  onRemove: (block: Block) => void
  onScan: () => void
  onPictures: () => void
  onScanEdit: (scan: ScanBlock, replace: boolean) => void
  onOcr: (scan: ScanBlock) => void
  onFlashcard: (block?: TextBlock) => void
  onGenerateCards: () => void
  onSummarize: () => void
  onExport: () => void
  onDelete: () => void
  scanMessage?: string
}
export function Editor(props: EditorProps) {
  const { note, subjects, active } = props
  const [tag, setTag] = useState('')
  const [tagOpen, setTagOpen] = useState(false)
  const tagInput = useRef<HTMLInputElement>(null)
  const titleInput = useFittedTextarea(note.title)
  const subject = subjects.find(item => item.id === note.subjectId)
  const selected = note.blocks.find(block => block.id === active)
  const addTag = () => {
    const value = tag.trim()
    if (value && !note.tags.some(item => item.toLowerCase() === value.toLowerCase())) props.onChange({ tags: [...note.tags, value] })
    setTag('')
    setTagOpen(false)
  }
  useEffect(() => { if (tagOpen) tagInput.current?.focus() }, [tagOpen])
  return <article className="editor-panel" aria-label="Note editor">
    <header className="editor-heading">
      <textarea ref={titleInput} rows={1} className="note-title" aria-label="Note title" placeholder="Untitled note" value={note.title}
        onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault() }}
        onChange={event => props.onChange({ title: event.target.value.replace(/[\r\n]+/g, ' ') })} />
      <div className="editor-meta-row">
        <div className="editor-note-details">
          <div className={'subject-select subject-' + (subject?.color ?? 'violet')}>
            <span className="subject-dot" />
            <select aria-label="Note subject" value={note.subjectId} onChange={event => props.onChange({ subjectId: event.target.value })}>
              {subjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <ChevronDown size={12} />
          </div>
          <div className="note-meta"><CalendarDays size={14} /> {longDate(note.updatedAt)}</div>
        </div>
        <div className="button-row editor-actions">
          <button className={'icon-button ' + (note.pinned ? 'pinned' : '')} title={note.pinned ? 'Unpin note' : 'Pin note'}
            aria-label={note.pinned ? 'Unpin note' : 'Pin note'} onClick={() => props.onChange({ pinned: !note.pinned })}><Pin size={18} /></button>
          <Menu label="Note options">
            <button onClick={() => props.onFlashcard(selected?.kind === 'text' ? selected : undefined)}><Layers size={15} /> Make flashcard</button>
            <button onClick={props.onGenerateCards}><Sparkles size={15} /> Generate flashcards</button>
            <button onClick={props.onExport}><FileText size={15} /> Export this note</button>
            <button className="danger-text" onClick={props.onDelete}><Trash2 size={15} /> Delete note</button>
          </Menu>
        </div>
      </div>
      <div className="tag-row">
        {note.tags.map(value => <button key={value} className="tag" title={'Remove tag ' + value} aria-label={'Remove tag ' + value}
          onClick={() => props.onChange({ tags: note.tags.filter(item => item !== value) })}><Tag size={12} />{value}<span aria-hidden>×</span></button>)}
        {tagOpen ? <form className="tag-form" onSubmit={event => { event.preventDefault(); addTag() }}>
          <input ref={tagInput} aria-label="Tag name" placeholder="Tag name" maxLength={32} value={tag} onChange={event => setTag(event.target.value)}
            onKeyDown={event => { if (event.key === 'Escape') setTagOpen(false) }} />
          <button type="submit">Add</button>
        </form> : <button className="tag tag-add" onClick={() => setTagOpen(true)}><Plus size={13} /> Add tag</button>}
      </div>
    </header>
    <div className="editor-toolbar" aria-label="Note tools">
      <div className="toolbar-media" role="group" aria-label="Scan and note actions">
        <button className="toolbar-scan scan-text-action" aria-label="Scan to text" onClick={props.onScan}><ScanText size={17} /> <span>Scan text</span></button>
        <button className="toolbar-scan" aria-label="Add picture" onClick={props.onPictures}><FileImage size={17} /> <span>Add photo</span></button>
        <button className="toolbar-scan" aria-label="Summarize note" onClick={props.onSummarize}><Sparkles size={16} /> <span>Summarize</span></button>
      </div>
      <div className="toolbar-format" role="group" aria-label="Text formatting">
        <span className="format-label" aria-hidden="true">Format</span>
        {textStyles.map(({ id, label, icon: Icon }) => <button key={id} className="icon-button toolbar-button"
          title={label} aria-label={label} aria-pressed={selected?.kind === 'text' && selected.style === id}
          onClick={() => props.onStyle(id)}><Icon size={18} /></button>)}
      </div>
    </div>
    {props.scanMessage && <div className="scan-confirmation" role="status"><ScanText size={15} />{props.scanMessage}</div>}
    <div className="note-content" aria-label={'Contents of ' + titleOf(note)}>
      {note.blocks.map((block, index) => <div key={block.id} className={'note-block' + (block.kind === 'scan' ? ' scan-block' : '') + (active === block.id ? ' active-block' : '')}>
        {block.kind === 'text' ? <TextEntry block={block} onFocus={() => props.onFocus(block.id)}
          onText={text => props.onBlock(block.id, { text })} onCheck={() => props.onBlock(block.id, { checked: !block.checked })}
          onContinue={(start, end) => props.onContinue(block, start, end)} /> :
          <figure className="scan-card" onFocus={() => props.onFocus(block.id)}>
            <ScanThumbnail scan={block} />
            <figcaption><span><FileImage size={15} />{block.name || 'Scanned page'}</span>
              <button className="scan-ocr" onClick={() => props.onOcr(block)}><ScanText size={16} /> Read text</button></figcaption>
          </figure>}
        <div className="block-actions"><Menu label={'Block ' + (index + 1) + ' options'}>
          {block.kind === 'text' && block.text.trim() && <button onClick={() => props.onFlashcard(block)}><Layers size={15} /> Make flashcard</button>}
          {block.kind === 'scan' && <>
            <button onClick={() => props.onScanEdit(block, false)}><ScanLine size={15} /> Edit scan</button>
            <button onClick={() => props.onScanEdit(block, true)}><RotateCw size={15} /> Replace scan</button>
          </>}
          <button disabled={index === 0} onClick={() => props.onMove(block.id, -1)}><ArrowUp size={15} /> Move up</button>
          <button disabled={index === note.blocks.length - 1} onClick={() => props.onMove(block.id, 1)}><ArrowDown size={15} /> Move down</button>
          <button className="danger-text" onClick={() => props.onRemove(block)}><Trash2 size={15} /> Remove block</button>
        </Menu></div>
      </div>)}
      <button className="add-block" onClick={() => props.onAdd()}><Plus size={16} /> Add text block</button>
    </div>
  </article>
}











