import { useState } from 'react'
import { Check, ChevronRight, Copy, FileText, FileType2, Globe, Hash, Image as ImageIcon, ListChecks } from 'lucide-react'
import { titleOf, type Note, type Subject } from './model'
import { Modal } from './ui'
import { buildFiles, deliver, formatInfo, type FileFormat } from './exportFormats'

/** The note as plain text, with lists, checkboxes and tables kept in shape. */
export function noteToText(note: Note) {
  let count = 0
  const lines = [titleOf(note), '']
  for (const block of note.blocks) {
    if (block.kind !== 'text' || !block.text.trim()) continue
    count = block.style === 'numbered' ? count + 1 : 0
    const text = block.text.trim()
    if (block.style === 'heading') lines.push('', text.toUpperCase())
    else if (block.style === 'subheading') lines.push('', text)
    else if (block.style === 'bullet') lines.push('• ' + text)
    else if (block.style === 'numbered') lines.push(count + '. ' + text)
    else if (block.style === 'check') lines.push((block.checked ? '[x] ' : '[ ] ') + text)
    else if (block.style === 'table') lines.push(...text.split('\n').map(row => row.split('\t').join('  |  ')))
    else if (block.style !== 'divider') lines.push(text)
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

function summary(note: Note) {
  const texts = note.blocks.flatMap(block => block.kind === 'text' ? [block] : [])
  const count = (style: string) => texts.filter(block => block.style === style).length
  return [count('bullet') && `${count('bullet')} bullets`, count('numbered') && `${count('numbered')} numbered`, count('table') && `${count('table')} ${count('table') === 1 ? 'table' : 'tables'}`, count('check') && `${count('check')} tasks`].filter(Boolean).join(' · ')
}

const icons: Record<FileFormat, typeof FileText> = { pdf: FileText, docx: FileType2, txt: ListChecks, md: Hash, html: Globe, png: ImageIcon }

export function ShareNote({ note, subjects, onClose }: { note: Note; subjects: Subject[]; onClose: () => void }) {
  const [busy, setBusy] = useState<FileFormat | ''>('')
  const [done, setDone] = useState('')
  const [problem, setProblem] = useState('')
  const text = noteToText(note)
  const preview = note.blocks.find(block => block.kind === 'text' && block.style !== 'heading' && block.text.trim())
  const flash = (what: string) => { setDone(what); window.setTimeout(() => setDone(current => current === what ? '' : current), 2200) }

  async function send(format: FileFormat) {
    setBusy(format); setProblem('')
    try {
      const files = await buildFiles(format, [note], subjects, titleOf(note))
      flash(await deliver(files, titleOf(note), formatInfo[format].mime) === 'saved' ? 'saved-' + format : format)
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setProblem('The file could not be made. Try again.')
    } finally { setBusy('') }
  }
  async function copy() {
    setProblem('')
    try { await navigator.clipboard.writeText(text); flash('copy') } catch { setProblem('Copy was blocked by the browser.') }
  }

  return <Modal title="Share" onClose={onClose}>
    <div className="share-page">
      <section className="share-preview" aria-label="Note preview">
        <strong>{titleOf(note)}</strong>
        {preview?.kind === 'text' && <p>{preview.text.slice(0, 120)}</p>}
        {summary(note) && <small>{summary(note)}</small>}
      </section>
      <h3 className="share-label">Send as</h3>
      <div className="share-rows">
        {(Object.keys(formatInfo) as FileFormat[]).map(format => {
          const Icon = icons[format]
          return <button key={format} type="button" disabled={!!busy} onClick={() => void send(format)}>
            <span className={'share-ico' + (format === 'pdf' ? ' hot' : '')}><Icon size={19} /></span>
            <span><strong>{formatInfo[format].label}</strong><small>{busy === format ? 'Making file…' : done.endsWith(format) ? (done.startsWith('saved') ? 'Saved to downloads' : 'Sent') : '.' + formatInfo[format].ext}</small></span>
            {done.endsWith(format) ? <Check size={18} /> : <ChevronRight size={18} />}
          </button>
        })}
        <button type="button" onClick={() => void copy()}>
          <span className="share-ico"><Copy size={19} /></span>
          <span><strong>Copy text</strong><small>{done === 'copy' ? 'Copied' : 'Paste it anywhere'}</small></span>
          {done === 'copy' ? <Check size={18} /> : <ChevronRight size={18} />}
        </button>
      </div>
      {problem && <p className="share-problem" role="alert">{problem}</p>}
    </div>
  </Modal>
}
