import { titleOf, type Note, type Subject, type TextBlock } from './model'
import { noteToText } from './ShareNote'
import { zip } from './zip'

export type FileFormat = 'pdf' | 'docx' | 'txt' | 'md' | 'html' | 'png'
export const formatInfo: Record<FileFormat, { label: string; ext: string; mime: string; hint: string }> = {
  pdf: { label: 'PDF', ext: 'pdf', mime: 'application/pdf', hint: 'Best for printing' },
  docx: { label: 'Word', ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', hint: 'Edit in Word or Docs' },
  txt: { label: 'Text', ext: 'txt', mime: 'text/plain', hint: 'Plain text' },
  md: { label: 'Markdown', ext: 'md', mime: 'text/markdown', hint: 'For notes apps' },
  html: { label: 'Web page', ext: 'html', mime: 'text/html', hint: 'Opens in any browser' },
  png: { label: 'Image', ext: 'png', mime: 'image/png', hint: 'One picture per page' },
}

export const safeName = (name: string) => (name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/, '').trim() || 'Snapstack notes')

const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const texts = (note: Note) => note.blocks.flatMap(block => block.kind === 'text' && block.text.trim() ? [block] : [])
const rows = (text: string) => text.split('\n').map(row => row.split('\t'))

function noteToMarkdown(note: Note) {
  const out = ['# ' + titleOf(note), '']
  let count = 0
  for (const block of texts(note)) {
    count = block.style === 'numbered' ? count + 1 : 0
    let text = block.text.trim()
    if (block.bold && block.style !== 'heading') text = '**' + text + '**'
    if (block.italic) text = '*' + text + '*'
    if (block.strike) text = '~~' + text + '~~'
    switch (block.style) {
      case 'heading': out.push('', '## ' + text, ''); break
      case 'subheading': out.push('', '### ' + text, ''); break
      case 'bullet': out.push('- ' + text); break
      case 'numbered': out.push(count + '. ' + text); break
      case 'check': out.push('- [' + (block.checked ? 'x' : ' ') + '] ' + text); break
      case 'quote': out.push('', '> ' + text, ''); break
      case 'callout': out.push('', '> ' + text, ''); break
      case 'highlight': out.push('==' + text + '==') ; break
      case 'code': out.push('', '```', block.text.trim(), '```', ''); break
      case 'divider': out.push('', '---', ''); break
      case 'table': {
        const grid = rows(block.text)
        out.push('', '| ' + grid[0].join(' | ') + ' |', '| ' + grid[0].map(() => '---').join(' | ') + ' |', ...grid.slice(1).map(row => '| ' + row.join(' | ') + ' |'), '')
        break
      }
      default: out.push('', text, '')
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

function noteToHtml(note: Note, subjects: Subject[]) {
  const subject = subjects.find(item => item.id === note.subjectId)?.name
  const body: string[] = []
  let list = ''
  const closeList = () => { if (list) { body.push('</' + list + '>'); list = '' } }
  const open = (tag: string) => { if (list !== tag) { closeList(); body.push('<' + tag + '>'); list = tag } }
  for (const block of texts(note)) {
    let text = esc(block.text.trim()).replace(/\n/g, '<br>')
    if (block.bold) text = '<b>' + text + '</b>'
    if (block.italic) text = '<i>' + text + '</i>'
    if (block.underline) text = '<u>' + text + '</u>'
    if (block.strike) text = '<s>' + text + '</s>'
    if (block.style === 'bullet') { open('ul'); body.push('<li>' + text + '</li>'); continue }
    if (block.style === 'numbered') { open('ol'); body.push('<li>' + text + '</li>'); continue }
    if (block.style === 'check') { open('ul'); body.push('<li>' + (block.checked ? '☑ ' : '☐ ') + text + '</li>'); continue }
    closeList()
    if (block.style === 'heading') body.push('<h2>' + text + '</h2>')
    else if (block.style === 'subheading') body.push('<h3>' + text + '</h3>')
    else if (block.style === 'quote') body.push('<blockquote>' + text + '</blockquote>')
    else if (block.style === 'callout') body.push('<p class="callout">' + text + '</p>')
    else if (block.style === 'highlight') body.push('<p><mark>' + text + '</mark></p>')
    else if (block.style === 'code') body.push('<pre>' + esc(block.text.trim()) + '</pre>')
    else if (block.style === 'divider') body.push('<hr>')
    else if (block.style === 'table') body.push('<table>' + rows(block.text).map((row, i) => '<tr>' + row.map(cell => (i ? '<td>' : '<th>') + esc(cell) + (i ? '</td>' : '</th>')).join('') + '</tr>').join('') + '</table>')
    else body.push('<p>' + text + '</p>')
  }
  closeList()
  return '<article><h1>' + esc(titleOf(note)) + '</h1>' + (subject ? '<p class="meta">' + esc(subject) + '</p>' : '') + body.join('\n') + '</article>'
}

const HTML_STYLE = 'body{font:17px/1.6 system-ui,sans-serif;max-width:720px;margin:32px auto;padding:0 18px;color:#1c1e22}article{margin-bottom:56px}h1{font-size:2rem;margin:.2em 0}.meta{color:#777;margin:0 0 1em}table{border-collapse:collapse;margin:1em 0;width:100%}td,th{border:1px solid #ccc;padding:6px 10px;text-align:left}th{background:#f3f3f3}blockquote{margin:1em 0;padding-left:14px;border-left:3px solid #ccc;color:#555}.callout{background:#f6f3ea;padding:10px 14px;border-radius:10px}pre{background:#f3f3f3;padding:12px;border-radius:8px;overflow:auto}'

function docxParagraph(block: TextBlock, count: number) {
  const run = (text: string, extra = '') => '<w:r><w:rPr>' + (block.bold || block.style === 'heading' ? '<w:b/>' : '') + (block.italic || block.style === 'quote' ? '<w:i/>' : '') + (block.underline ? '<w:u w:val="single"/>' : '') + (block.strike ? '<w:strike/>' : '') + extra + '</w:rPr><w:t xml:space="preserve">' + esc(text) + '</w:t></w:r>'
  const lines = block.text.trim().split('\n')
  const prefix = block.style === 'bullet' ? '•\t' : block.style === 'numbered' ? count + '.\t' : block.style === 'check' ? (block.checked ? '☑\t' : '☐\t') : ''
  const indent = prefix ? '<w:ind w:left="540" w:hanging="360"/>' : block.style === 'quote' ? '<w:ind w:left="540"/>' : ''
  const size = block.style === 'heading' ? '<w:sz w:val="34"/>' : block.style === 'subheading' ? '<w:sz w:val="28"/><w:b/>' : block.style === 'code' ? '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/>' : ''
  const align = block.align && block.align !== 'left' ? '<w:jc w:val="' + (block.align === 'justify' ? 'both' : block.align) + '"/>' : ''
  const body = lines.map((line, i) => (i ? '<w:r><w:br/></w:r>' : '') + (i === 0 && prefix ? '<w:r><w:t xml:space="preserve">' + prefix.replace('\t', '</w:t><w:tab/><w:t xml:space="preserve">') + '</w:t></w:r>' : '') + run(line, size)).join('')
  return '<w:p><w:pPr><w:spacing w:after="120"/>' + indent + align + '</w:pPr>' + body + '</w:p>'
}

function noteToDocx(note: Note) {
  const out = ['<w:p><w:pPr><w:spacing w:after="160"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="48"/></w:rPr><w:t xml:space="preserve">' + esc(titleOf(note)) + '</w:t></w:r></w:p>']
  let count = 0
  for (const block of texts(note)) {
    count = block.style === 'numbered' ? count + 1 : 0
    if (block.style === 'table') {
      const border = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side => '<w:' + side + ' w:val="single" w:sz="4" w:color="BBBBBB"/>').join('')
      out.push('<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>' + border + '</w:tblBorders></w:tblPr>' +
        rows(block.text).map((row, i) => '<w:tr>' + row.map(cell => '<w:tc><w:p><w:r>' + (i ? '' : '<w:rPr><w:b/></w:rPr>') + '<w:t xml:space="preserve">' + esc(cell) + '</w:t></w:r></w:p></w:tc>').join('') + '</w:tr>').join('') + '</w:tbl><w:p/>')
    } else if (block.style === 'divider') out.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:color="BBBBBB"/></w:pBdr></w:pPr></w:p>')
    else out.push(docxParagraph(block, count))
  }
  return out.join('')
}

function docxFile(notes: Note[]) {
  const body = notes.map((note, i) => (i ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : '') + noteToDocx(note)).join('')
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
  return zip([
    { name: '[Content_Types].xml', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
    { name: '_rels/.rels', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { name: 'word/document.xml', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + ns + '><w:body>' + body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>' },
  ])
}

/** Makes one file (or several images) from the given notes. Scanned photos are kept in PDF only. */
export async function buildFiles(format: FileFormat, notes: Note[], subjects: Subject[], name: string, options?: { pdf?: Blob }): Promise<{ blob: Blob; name: string }[]> {
  const base = safeName(name)
  const info = formatInfo[format]
  const one = (blob: Blob) => [{ blob, name: base + '.' + info.ext }]
  if (format === 'pdf') {
    if (options?.pdf) return one(options.pdf)
    const { exportPdf } = await import('./pdf')
    return one(await exportPdf(notes, subjects, { paper: 'a4', smaller: false }))
  }
  if (format === 'png') {
    const pdf = options?.pdf ?? await (await import('./pdf')).exportPdf(notes, subjects, { paper: 'a4', smaller: false })
    const { renderPngs } = await import('./preview-pdf')
    const pages = await renderPngs(pdf)
    return pages.map((blob, i) => ({ blob, name: base + (pages.length > 1 ? ' ' + (i + 1) : '') + '.png' }))
  }
  if (format === 'docx') return one(docxFile(notes))
  if (format === 'txt') return one(new Blob([notes.map(noteToText).join('\n\n————————\n\n') + '\n'], { type: info.mime + ';charset=utf-8' }))
  if (format === 'md') return one(new Blob([notes.map(noteToMarkdown).join('\n\n---\n\n') + '\n'], { type: info.mime + ';charset=utf-8' }))
  return one(new Blob(['<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(base) + '</title><style>' + HTML_STYLE + '</style><body>' + notes.map(note => noteToHtml(note, subjects)).join('\n') + '</body></html>'], { type: 'text/html;charset=utf-8' }))
}

/** Shares the files with the phone's share menu when possible, otherwise downloads them. Returns 'shared' or 'saved'. */
export async function deliver(files: { blob: Blob; name: string }[], title: string, mime: string): Promise<'shared' | 'saved'> {
  const list = files.map(file => new File([file.blob], file.name, { type: mime }))
  if (navigator.canShare?.({ files: list })) { await navigator.share({ files: list, title }); return 'shared' }
  for (const [i, file] of list.entries()) {
    const url = URL.createObjectURL(file)
    Object.assign(document.createElement('a'), { href: url, download: file.name }).click()
    window.setTimeout(() => URL.revokeObjectURL(url), 4000)
    if (i < list.length - 1) await new Promise(resolve => window.setTimeout(resolve, 250))
  }
  return 'saved'
}
