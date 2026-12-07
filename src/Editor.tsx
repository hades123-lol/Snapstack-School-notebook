import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowDown, ArrowUp, Bold, CalendarDays, ChevronDown, Code2, FileImage, FileText, Heading1, Heading2, Highlighter, Info, Italic, Layers, List, ListChecks, ListOrdered, Minus, MoreHorizontal, Palette, Pin, Plus, Quote, RemoveFormatting, RotateCw, ScanLine, ScanText, Search, Sparkles, Strikethrough, Tag, Trash2, Type, Underline } from 'lucide-react'
import { fonts, longDate, markColors, textColors, titleOf, type Align, type Block, type FontKey, type Note, type ScanBlock, type Subject, type TextBlock, type TextStyle } from './model'
import { blockStyle, colorLabels, defaultSize, fontLabels, fontStacks, markHex, numbering, sizeSteps, styleLabels, styleSize, subjectHex, textHex } from './format'
import { Select } from './ui'
import { useSettings } from './settings'
import { ScanTable } from './ScanTable'
import { readScan } from './storage'
import { textMatches } from './noteSearch'

const styleIcons: Record<TextStyle, typeof Type> = {
  text: Type, heading: Heading1, subheading: Heading2, bullet: List, numbered: ListOrdered, check: ListChecks, highlight: Highlighter,
  quote: Quote, callout: Info, code: Code2, table: List, divider: Minus,
}
const styleChoices: TextStyle[] = ['text', 'heading', 'subheading', 'bullet', 'numbered', 'check', 'highlight', 'quote', 'callout', 'code', 'divider']
const placeholders: Record<TextStyle, string> = {
  text: 'Start writing…', heading: 'Heading', subheading: 'Subheading', bullet: 'List item', numbered: 'List item', check: 'To-do item',
  highlight: 'Something to remember…', quote: 'Quote', callout: 'Tip or reminder…', code: 'Code or formula', table: 'Enter one row per line, with tabs between cells', divider: '',
}

export function Menu({ label, trigger, children }: { label: string; trigger?: ReactNode; children: ReactNode }) {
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
    <summary className={trigger ? 'toolbar-scan' : 'icon-button'} aria-label={label}>{trigger ?? <MoreHorizontal size={19} />}</summary>
    <div className="menu-panel" onClick={() => ref.current?.removeAttribute('open')}>{children}</div>
  </details>
}

function useFittedTextarea(text: string, style?: TextStyle, ...extra: unknown[]) {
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
    // A web font that finishes loading after the first measure changes the line breaks, so measure again.
    const fonts = document.fonts
    fonts?.addEventListener?.('loadingdone', fit)
    void fonts?.ready.then(fit)
    return () => { observer.disconnect(); fonts?.removeEventListener?.('loadingdone', fit) }
  }, [text, style, ...extra])
  return ref
}

function TextEntry({ block, number, onText, onCheck, onFocus, onContinue, onToggle }: {
  block: TextBlock
  number?: number
  onText: (value: string) => void
  onCheck: () => void
  onFocus: () => void
  onContinue: (start: number, end: number) => void
  onToggle: (key: 'bold' | 'italic' | 'underline') => void
}) {
  const settings = useSettings()
  const ref = useFittedTextarea(block.text, block.style, block.size, block.font, settings.size, settings.font)
  const css = blockStyle(block, settings)
  if (block.style === 'divider') return <div className="text-entry type-divider" tabIndex={0} role="separator" aria-label="Divider" data-block={block.id} onFocus={onFocus}><hr /></div>
  const accent = block.style === 'callout' || block.style === 'quote' || block.style === 'highlight'
  return <div className={'text-entry type-' + block.style + (block.checked && block.style === 'check' ? ' line-done' : '') + (block.mark ? ' has-mark' : '')}>
    {block.style === 'check' && <input type="checkbox" checked={Boolean(block.checked)} aria-label={'Mark complete: ' + (block.text || 'checklist item')} onChange={onCheck} />}
    {block.style === 'bullet' && <span className="note-bullet" aria-hidden />}
    {block.style === 'numbered' && <span className="note-number" aria-hidden style={{ color: block.color ? textHex[block.color] : undefined }}>{number ?? 1}.</span>}
    {block.style === 'callout' && <Info size={18} className="callout-icon" aria-hidden />}
    {block.style === 'table' && <ScanTable text={block.text} />}
    {block.style === 'table' && <span className="table-edit-label">Edit rows · Use tabs between cells</span>}
    <textarea ref={ref} data-block={block.id} rows={1} aria-label={block.style === 'text' ? 'Note text' : 'Note ' + styleLabels[block.style].toLowerCase()}
      placeholder={placeholders[block.style]} spellCheck={settings.spellcheck}
      value={block.text} onFocus={onFocus} onChange={event => onText(event.target.value)}
      style={block.style === 'table' ? undefined : (accent && block.mark ? { ...css, background: 'transparent' } : css)}
      onKeyDown={event => {
        if ((event.ctrlKey || event.metaKey) && !event.altKey) {
          const key = event.key.toLowerCase()
          const map = { b: 'bold', i: 'italic', u: 'underline' } as const
          if (key in map) { event.preventDefault(); onToggle(map[key as keyof typeof map]); return }
        }
        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
        if (['text', 'highlight', 'table', 'quote', 'callout', 'code'].includes(block.style)) return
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

function Swatches<T extends string>({ label, icon, value, items, hex, onPick, clearLabel }: {
  label: string; icon: ReactNode; value?: T; items: readonly T[]; hex: Record<T, string>; onPick: (value: T | undefined) => void; clearLabel: string
}) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number }>()
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const measure = useCallback(() => {
    const el = trigger.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const width = 4 * 34 + 3 * 8 + 12 + 2
    const below = window.innerHeight - rect.bottom
    const flip = below < 190 && rect.top > below
    setPos({
      left: Math.min(Math.max(8, rect.left), window.innerWidth - width - 8),
      top: flip ? undefined : rect.bottom + 8,
      bottom: flip ? window.innerHeight - rect.top + 8 : undefined,
    })
  }, [])
  useLayoutEffect(() => { if (open) measure() }, [open, measure])
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      const target = event.target as Node
      if (!panel.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false)
    }
    const scroll = (event: Event) => { if (!panel.current?.contains(event.target as Node)) setOpen(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', scroll, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', scroll, true)
    }
  }, [open, measure])
  const pick = (next: T | undefined) => { onPick(next); setOpen(false) }
  const host = trigger.current?.closest('dialog') ?? document.body
  return <>
    <button ref={trigger} type="button" className={'swatch-trigger' + (open ? ' open' : '')} aria-label={label} aria-haspopup="dialog" aria-expanded={open}
      onClick={() => setOpen(value => !value)}>{icon}<i className="swatch-current" style={{ background: value ? hex[value] : 'transparent' }} /></button>
    {open && pos && createPortal(
      <div ref={panel} className="menu-panel swatch-pop" role="dialog" aria-label={label} style={{ left: pos.left, top: pos.top ?? 'auto', bottom: pos.bottom ?? 'auto' }}>
        <div className="swatch-panel">
          <div className="swatch-grid" role="group" aria-label={label}>
            {items.map(item => <button key={item} type="button" className={'swatch' + (value === item ? ' on' : '')} style={{ background: hex[item] }}
              aria-label={colorLabels[item] ?? item} aria-pressed={value === item} title={colorLabels[item] ?? item} onClick={() => pick(item)} />)}
          </div>
          <button type="button" className="swatch-clear" onClick={() => pick(undefined)}>{clearLabel}</button>
        </div>
      </div>, host)}
  </>
}

function FormatBar({ block, onStyle, onPatch }: { block?: TextBlock; onStyle: (style: TextStyle) => void; onPatch: (patch: Partial<TextBlock>) => void }) {
  const settings = useSettings()
  const off = !block || block.style === 'divider' || block.style === 'table'
  const fontNow: FontKey = block?.font ?? (block?.style === 'code' ? 'mono' : settings.font)
  const sizeNow = block?.size ?? (block ? styleSize[block.style] : undefined) ?? settings.size
  const step = (delta: number) => {
    const list = [...sizeSteps] as number[]
    if (!list.includes(sizeNow)) list.push(sizeNow)
    list.sort((x, y) => x - y)
    const at = list.indexOf(sizeNow)
    const next = list[Math.min(list.length - 1, Math.max(0, at + delta))]
    onPatch({ size: next === defaultSize && !styleSize[block?.style ?? 'text'] ? undefined : next })
  }
  const toggle = (key: 'bold' | 'italic' | 'underline' | 'strike') => {
    const current = key === 'bold' ? block?.bold ?? (block?.style === 'heading' || block?.style === 'subheading') : block?.[key]
    onPatch({ [key]: !current })
  }
  const on = (key: 'bold' | 'italic' | 'underline' | 'strike') => key === 'bold' ? Boolean(block?.bold ?? (block?.style === 'heading' || block?.style === 'subheading')) : Boolean(block?.[key])
  const aligns: [Align, typeof AlignLeft, string][] = [['left', AlignLeft, 'Align left'], ['center', AlignCenter, 'Align center'], ['right', AlignRight, 'Align right'], ['justify', AlignJustify, 'Justify']]
  return <div className="format-bar" role="toolbar" aria-label="Text formatting">
    <Select compact className="fb-style" label="Block style" value={block?.style ?? 'text'} onChange={onStyle}
      icon={block ? (() => { const Icon = styleIcons[block.style]; return <Icon size={16} /> })() : <Type size={16} />}
      options={styleChoices.map(id => ({ value: id, label: styleLabels[id], icon: (() => { const Icon = styleIcons[id]; return <Icon size={16} /> })() }))} />
    <Select compact className="fb-font" label="Font" value={fontNow} onChange={value => onPatch({ font: value === 'sans' && !block?.font ? undefined : value })}
      options={fonts.map(id => ({ value: id, label: fontLabels[id], style: { fontFamily: fontStacks[id] } }))} />
    <div className="fb-group fb-size" role="group" aria-label="Text size">
      <button type="button" disabled={off} aria-label="Smaller text" onClick={() => step(-1)}><Minus size={15} /></button>
      <output aria-label="Current size">{sizeNow}</output>
      <button type="button" disabled={off} aria-label="Larger text" onClick={() => step(1)}><Plus size={15} /></button>
    </div>
    <div className="fb-group" role="group" aria-label="Text style">
      <button type="button" disabled={off} aria-pressed={on('bold')} aria-label="Bold" title="Bold (Ctrl+B)" onClick={() => toggle('bold')}><Bold size={16} /></button>
      <button type="button" disabled={off} aria-pressed={on('italic')} aria-label="Italic" title="Italic (Ctrl+I)" onClick={() => toggle('italic')}><Italic size={16} /></button>
      <button type="button" disabled={off} aria-pressed={on('underline')} aria-label="Underline" title="Underline (Ctrl+U)" onClick={() => toggle('underline')}><Underline size={16} /></button>
      <button type="button" disabled={off} aria-pressed={on('strike')} aria-label="Strikethrough" onClick={() => toggle('strike')}><Strikethrough size={16} /></button>
    </div>
    <div className={'fb-group fb-swatches' + (off ? ' disabled' : '')}>
      <Swatches label="Text color" icon={<Palette size={16} />} value={block?.color} items={textColors} hex={textHex} clearLabel="Default color" onPick={color => !off && onPatch({ color })} />
      <Swatches label="Highlight color" icon={<Highlighter size={16} />} value={block?.mark} items={markColors} hex={markHex} clearLabel="No highlight" onPick={mark => !off && onPatch({ mark })} />
    </div>
    <div className="fb-group fb-align" role="group" aria-label="Alignment">
      {aligns.map(([id, Icon, name]) => <button key={id} type="button" disabled={off} aria-label={name} title={name} aria-pressed={(block?.align ?? 'left') === id}
        onClick={() => onPatch({ align: id === 'left' ? undefined : id })}><Icon size={16} /></button>)}
    </div>
    <button type="button" className="fb-clear" disabled={off} aria-label="Clear formatting" title="Clear formatting"
      onClick={() => onPatch({ font: undefined, size: undefined, color: undefined, mark: undefined, bold: undefined, italic: undefined, underline: undefined, strike: undefined, align: undefined })}><RemoveFormatting size={16} /></button>
  </div>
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
  onFind: (block: string, start: number, end: number) => void
  onUndo: () => void
  undoLabel?: string
  undoMessage: string
  scanMessage?: string
}
export function Editor(props: EditorProps) {
  const { note, subjects, active } = props
  const [tag, setTag] = useState('')
  const [tagOpen, setTagOpen] = useState(false)
  const tagInput = useRef<HTMLInputElement>(null)
  const [finding, setFinding] = useState(false)
  const [fmtOpen, setFmtOpen] = useState(() => !window.matchMedia('(max-width: 600px)').matches)
  const [search, setSearch] = useState('')
  const [matchIndex, setMatchIndex] = useState(-1)
  const findInput = useRef<HTMLInputElement>(null)
  const findButton = useRef<HTMLButtonElement>(null)
  const matches = finding ? textMatches(note.blocks.filter(block => block.kind === 'text'), search.trim()) : []

  function jumpToMatch(direction: 1 | -1) {
    if (!matches.length) return
    const next = matchIndex < 0 && direction === -1 ? matches.length - 1 : (matchIndex + direction + matches.length) % matches.length
    const match = matches[next]
    setMatchIndex(next)
    props.onFind(match.block, match.start, match.end)
  }

  function closeFind() {
    setFinding(false)
    findButton.current?.focus()
  }

  useEffect(() => { if (finding) findInput.current?.focus() }, [finding])
  const titleInput = useFittedTextarea(note.title)
  const numbers = numbering(note.blocks)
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
          <Select className="subject-pick" label="Note subject" value={note.subjectId} onChange={value => props.onChange({ subjectId: value })}
            options={subjects.map(item => ({ value: item.id, label: item.name, dot: subjectHex[item.color] }))} />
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
        <button className="toolbar-scan scan-text-action" aria-label="Scan to text" onClick={props.onScan}><ScanText size={17} /> <span>Scan to text</span></button>
        <button className="toolbar-scan" onClick={props.onPictures}><FileImage size={17} /> <span>Add photo</span></button>
        <button className="toolbar-scan" aria-label="Summarize note" onClick={props.onSummarize}><Sparkles size={16} /> <span>Summarize</span></button>
      </div>
      <button type="button" className="toolbar-scan" ref={findButton} aria-expanded={finding} onClick={() => finding ? closeFind() : setFinding(true)}>
        <Search size={17} /> Find in note
      </button>
    </div>
    <div className="mobile-tools" role="toolbar" aria-label="Note tools">
      <button type="button" aria-pressed={fmtOpen} aria-label="Format text" className={fmtOpen ? 'on' : ''} onClick={() => setFmtOpen(open => !open)}><Type size={21} /></button>
      <button type="button" aria-label="Bulleted list" className={selected?.kind === 'text' && selected.style === 'bullet' ? 'on' : ''} onClick={() => props.onStyle(selected?.kind === 'text' && selected.style === 'bullet' ? 'text' : 'bullet')}><List size={21} /></button>
      <button type="button" aria-label="Checklist" className={selected?.kind === 'text' && selected.style === 'check' ? 'on' : ''} onClick={() => props.onStyle(selected?.kind === 'text' && selected.style === 'check' ? 'text' : 'check')}><ListChecks size={21} /></button>
      <button type="button" aria-label="Scan to text" onClick={props.onScan}><ScanText size={21} /></button>
      <button type="button" aria-label="Add photo" onClick={props.onPictures}><FileImage size={21} /></button>
      <button type="button" aria-label="Summarize note" onClick={props.onSummarize}><Sparkles size={21} /></button>
      <button type="button" aria-label="Find in note" aria-pressed={finding} className={finding ? 'on' : ''} onClick={() => finding ? closeFind() : setFinding(true)}><Search size={21} /></button>
    </div>
    <div className={'format-wrap' + (fmtOpen ? ' open' : '')}>
      <button type="button" className="format-toggle" aria-expanded={fmtOpen} onClick={() => setFmtOpen(open => !open)}>
        <Type size={17} /> <span>Format text</span> <ChevronDown size={16} className="format-chevron" />
      </button>
      {fmtOpen && selected?.kind !== 'text' && <p className="format-hint">Tap a paragraph in your note first, then choose how it looks.</p>}
      <FormatBar block={selected?.kind === 'text' ? selected : undefined} onStyle={props.onStyle}
        onPatch={patch => selected?.kind === 'text' && props.onBlock(selected.id, patch)} />
    </div>
    {finding && <form className="note-find" onSubmit={event => { event.preventDefault(); jumpToMatch(1) }}
      onKeyDown={event => { if (event.key === 'Escape') closeFind() }}>
      <label className="field"><span className="find-label">Find text in note</span>
        <input ref={findInput} type="search" value={search} placeholder="Find text in note"
          onChange={event => { setSearch(event.target.value); setMatchIndex(-1) }} />
      </label>
      <span className="find-count" role="status">{search.trim() && (matches.length
        ? (matchIndex >= 0 && matchIndex < matches.length ? (matchIndex + 1) + ' of ' : '') + matches.length + ' matches'
        : 'No matches')}</span>
      <div className="find-controls">
        <button type="button" className="button secondary" disabled={!matches.length} onClick={() => jumpToMatch(-1)}>Previous</button>
        <button type="submit" className="button secondary" disabled={!matches.length}>Next</button>
      </div>
    </form>}
    <div role="status" className="note-edit-status">{props.undoLabel ?? props.undoMessage}</div>
    {props.undoLabel && <button type="button" className="button secondary undo-note-action" onClick={props.onUndo}>Undo</button>}
    {props.scanMessage && <div className="scan-confirmation" role="status"><ScanText size={15} />{props.scanMessage}</div>}
    <div className="note-content" aria-label={'Contents of ' + titleOf(note)}>
      {note.blocks.map((block, index) => <div key={block.id} className={'note-block' + (block.kind === 'scan' ? ' scan-block' : '') + (active === block.id ? ' active-block' : '')}>
        {block.kind === 'text' ? <TextEntry block={block} number={numbers.get(index)} onToggle={key => props.onBlock(block.id, { [key]: !block[key] })} onFocus={() => props.onFocus(block.id)}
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
      <div className="add-row">
        <button className="add-block" onClick={() => props.onAdd()}><Plus size={16} /> Add text</button>
        <button className="add-chip" onClick={() => props.onAdd('heading')}><Heading1 size={15} /> Heading</button>
        <button className="add-chip" onClick={() => props.onAdd('check')}><ListChecks size={15} /> Checklist</button>
        <button className="add-chip" onClick={() => props.onAdd('callout')}><Info size={15} /> Callout</button>
        <button className="add-chip" onClick={() => props.onAdd('divider')}><Minus size={15} /> Divider</button>
      </div>
    </div>
  </article>
}











