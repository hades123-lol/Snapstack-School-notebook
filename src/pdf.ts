import { jsPDF } from 'jspdf'
import { cardKey, suggestFlashcards } from './autoCards'
import { summarizeBlocks } from './summary'
import { canvasBlob, drawRotated, loadImage } from './image'
import { longDate, titleOf, type Flashcard, type Note, type Subject, type TextBlock } from './model'
import { fontScale, markHex, pdfFamily, styleBold, styleSize, textHex } from './format'
import { readScan } from './storage'
import { asset } from './ui'

export type PdfOptions = { paper: 'a4' | 'letter'; smaller: boolean; reviewer?: { title: string; cards: Flashcard[] } }

let fonts: Promise<string[]> | undefined
function getFonts() {
  fonts ??= Promise.all(['regular', 'bold'].map(async weight => {
    const response = await fetch(asset('fonts/inter-' + weight + '.ttf'))
    if (!response.ok) throw new Error('The PDF fonts could not be loaded.')
    const bytes = new Uint8Array(await response.arrayBuffer())
    const parts: string[] = []
    for (let offset = 0; offset < bytes.length; offset += 16384) {
      parts.push(String.fromCharCode(...bytes.subarray(offset, offset + 16384)))
    }
    return btoa(parts.join(''))
  })).catch(error => { fonts = undefined; throw error })
  return fonts
}

export async function exportPdf(notes: Note[], subjects: Subject[], options: PdfOptions) {
  const pdf = new jsPDF({ unit: 'pt', format: options.paper, compress: true, putOnlyUsedFonts: true })
  const [regular, bold] = await getFonts()
  pdf.addFileToVFS('Inter-Regular.ttf', regular)
  pdf.addFileToVFS('Inter-Bold.ttf', bold)
  pdf.addFont('Inter-Regular.ttf', 'Inter', 'normal')
  pdf.addFont('Inter-Bold.ttf', 'Inter', 'bold')
  pdf.setProperties({ title: options.reviewer?.title ?? (notes.length === 1 ? titleOf(notes[0]) : 'Snapstack notes'), creator: 'Snapstack' })

  const margin = 46
  const width = pdf.internal.pageSize.getWidth()
  const height = pdf.internal.pageSize.getHeight()
  const contentWidth = width - 2 * margin
  let y = margin

  function newPage() {
    pdf.addPage()
    y = margin
  }

  function write(text: string, size = 12, strong = false, highlight = false, fill = '#25243a') {
    pdf.setFont('Inter', strong ? 'bold' : 'normal')
    pdf.setFontSize(size)
    const lineHeight = size * 1.45
    const lines: string[] = pdf.splitTextToSize(text, contentWidth - (highlight ? 12 : 0))
    for (const line of lines) {
      if (y + lineHeight > height - margin) newPage()
      if (highlight) {
        pdf.setFillColor('#fff1b8')
        pdf.roundedRect(margin, y, Math.min(pdf.getTextWidth(line) + 12, contentWidth), lineHeight, 3, 3, 'F')
      }
      pdf.setTextColor(fill)
      pdf.text(line, margin + (highlight ? 6 : 0), y + size)
      y += lineHeight
    }
    y += 7
  }

  const pdfSafe = (text: string) => !/[^\u0000-\u00ff\u2018\u2019\u201c\u201d\u2013\u2014\u2022\u2026]/u.test(text)
  const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]

  /** Draws one note block with its font, size, color, highlight, alignment and list or quote styling. */
  function writeBlock(block: TextBlock, number?: number) {
    const style = block.style
    if (style === 'divider') {
      if (y + 20 > height - margin) newPage()
      pdf.setDrawColor('#c9c6dd')
      pdf.setLineWidth(0.8)
      pdf.line(margin, y + 8, width - margin, y + 8)
      y += 22
      return
    }
    const raw = style === 'table' ? block.text.replaceAll('\t', '  |  ') : block.text
    const latin = pdfSafe(raw)
    const wanted = block.font ?? (style === 'code' ? 'mono' : 'sans')
    const bold = block.bold ?? Boolean(styleBold[style])
    const italic = block.italic ?? style === 'quote'
    const px = block.size ?? styleSize[style] ?? 16
    const size = Math.max(8, Math.round(px * 0.75 * (fontScale[wanted] ? Math.min(fontScale[wanted]!, 1.12) : 1) * 10) / 10)
    if (latin && pdfFamily(wanted) === 'serif') pdf.setFont('times', bold && italic ? 'bolditalic' : bold ? 'bold' : italic ? 'italic' : 'normal')
    else if (latin && pdfFamily(wanted) === 'mono') pdf.setFont('courier', bold && italic ? 'bolditalic' : bold ? 'bold' : italic ? 'italic' : 'normal')
    else pdf.setFont('Inter', bold ? 'bold' : 'normal')
    pdf.setFontSize(size)
    const list = style === 'bullet' || style === 'numbered' || style === 'check'
    const indent = list ? 18 : style === 'quote' ? 16 : style === 'callout' ? 14 : style === 'code' ? 8 : 0
    const pad = style === 'callout' || style === 'code' ? 8 : 0
    const innerWidth = contentWidth - indent - pad * 2 - (style === 'highlight' && !block.mark ? 12 : 0)
    const lines: string[] = pdf.splitTextToSize(raw, innerWidth)
    const lineHeight = size * 1.45
    const ink = block.color ? textHex[block.color] : style === 'quote' ? '#4a4768' : '#25243a'
    const fill = block.mark ? markHex[block.mark] : style === 'highlight' ? '#fff1b8' : style === 'callout' ? '#ecebff' : style === 'code' ? '#f0f1f6' : undefined
    const left = margin + indent
    const textWidthOf = (line: string) => pdf.getTextWidth(line)
    const place = (line: string) => block.align === 'center' ? left + pad + (innerWidth - textWidthOf(line)) / 2
      : block.align === 'right' ? left + pad + innerWidth - textWidthOf(line) : left + pad
    let first = true
    for (const line of lines) {
      if (y + lineHeight > height - margin) newPage()
      const x = place(line)
      if (fill) {
        pdf.setFillColor(fill)
        if (style === 'callout' || style === 'code') pdf.rect(margin, y, contentWidth, lineHeight, 'F')
        else pdf.roundedRect(x - 3, y, Math.min(textWidthOf(line) + 6, innerWidth + 6), lineHeight, 3, 3, 'F')
      }
      if (style === 'callout') { pdf.setFillColor('#7a4de0'); pdf.rect(margin, y, 3, lineHeight, 'F') }
      if (style === 'quote') { pdf.setFillColor('#b9a7f0'); pdf.rect(margin + 3, y, 2.5, lineHeight, 'F') }
      pdf.setTextColor(ink)
      if (first && list) {
        const mark = style === 'bullet' ? '•' : style === 'numbered' ? (number ?? 1) + '.' : ''
        if (style === 'check') {
          pdf.setDrawColor(ink)
          pdf.setLineWidth(0.9)
          pdf.rect(margin, y + size * 0.18, size * 0.78, size * 0.78)
          if (block.checked) { pdf.line(margin + 1.5, y + size * 0.6, margin + size * 0.3, y + size * 0.85); pdf.line(margin + size * 0.3, y + size * 0.85, margin + size * 0.7, y + size * 0.3) }
        } else pdf.text(mark, margin + 2, y + size)
      }
      pdf.text(line, x, y + size)
      const w = textWidthOf(line)
      if (block.underline || block.strike || (style === 'check' && block.checked)) {
        pdf.setDrawColor(ink)
        pdf.setLineWidth(Math.max(0.6, size / 18))
        if (block.underline) pdf.line(x, y + size + 1.6, x + w, y + size + 1.6)
        if (block.strike || (style === 'check' && block.checked)) pdf.line(x, y + size * 0.62, x + w, y + size * 0.62)
      }
      y += lineHeight
      first = false
    }
    y += 7 + (style === 'callout' || style === 'code' ? 3 : 0)
  }

  if (options.reviewer) {
    const { title, cards } = options.reviewer
    const accent = '#373fa3'
    const cardsByNote = new Map<string, Flashcard[]>()
    for (const card of cards) {
      const saved = cardsByNote.get(card.noteId)
      if (saved) saved.push(card)
      else cardsByNote.set(card.noteId, [card])
    }
    const topics = notes.map(note => {
      const saved = cardsByNote.get(note.id) ?? []
      const unique = new Map(saved.map(card => [cardKey(card), card]))
      const answerKey = (answer: string) => answer.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase()
      const savedAnswers = new Set(saved.map(card => answerKey(card.answer)))
      const suggested = suggestFlashcards(note, saved).filter(card => !savedAnswers.has(answerKey(card.answer)))
      const questions = [...unique.values(), ...suggested].slice(0, 5)
      return { note, points: summarizeBlocks(note.blocks), questions }
    })
    const questions = topics.flatMap(topic => topic.questions.map(card => ({ ...card, source: titleOf(topic.note) })))
    const subjectNames = subjects.filter(subject => notes.some(note => note.subjectId === subject.id)).map(subject => subject.name)

    write('SNAPSTACK REVIEWER', 10, true, false, accent)
    write(title, 26, true)
    if (subjectNames.length) write(subjectNames.join('  /  '), 11, false, false, '#52617d')
    y += 12
    write('Key points', 19, true, false, accent)
    for (const { note, points } of topics) {
      if (y + 80 > height - margin) newPage()
      write(titleOf(note), 14, true)
      if (!points.length) write('No readable note text available.', 11, false, false, '#52617d')
      for (const point of points) write('•  ' + point)
      y += 7
    }

    if (y + 90 > height - margin) newPage()
    write('Practice questions', 19, true, false, accent)
    if (!questions.length) write('Add more text or flashcards to your notes to include practice questions.', 11, false, false, '#52617d')
    for (const [index, card] of questions.entries()) {
      if (y + 66 > height - margin) newPage()
      write((index + 1) + '. ' + card.prompt)
      pdf.setDrawColor('#b3bcd0')
      pdf.line(margin, y + 8, width - margin, y + 8)
      y += 25
    }

    if (questions.length) {
      newPage()
      write('Answer key', 22, true, false, accent)
      for (const [index, card] of questions.entries()) {
        if (y + 48 > height - margin) newPage()
        write((index + 1) + '. ' + card.answer, 12, true)
        write(card.source, 10, false, false, '#52617d')
      }
    }

    const total = pdf.getNumberOfPages()
    for (let page = 1; page <= total; page++) {
      pdf.setPage(page)
      pdf.setFont('Inter', 'normal')
      pdf.setFontSize(9)
      pdf.setTextColor('#52617d')
      pdf.text(page + ' / ' + total, width - margin, height - 22, { align: 'right' })
    }
    return pdf.output('blob')
  }

  for (const [index, note] of notes.entries()) {
    if (index > 0) newPage()
    const subject = subjects.find(item => item.id === note.subjectId)
    write([subject?.name, longDate(note.updatedAt)].filter(Boolean).join('  /  '), 10, true, false, '#4f46e5')
    write(titleOf(note), 25, true)
    if (note.tags.length) write(note.tags.join('   ·   '), 10, false, false, '#625e7b')
    y += 11

    let counter = 0
    for (const block of note.blocks) {
      if (block.kind === 'text') {
        if (block.style === 'numbered') counter = block.num && counter === 0 ? block.num : counter + 1
        else counter = 0
        if (!block.text.trim() && block.style !== 'divider') continue
        writeBlock(block, counter)
        continue
      }
      counter = 0

      const original = await readScan(block.file)
      const image = await loadImage(original)
      const compressed = options.smaller ? await canvasBlob(drawRotated(image, 0, 1150).surface, 0.56) : original
      const data = compressed.size < original.size ? compressed : original
      const proportion = image.naturalWidth / image.naturalHeight
      const fullHeight = height - 2 * margin
      let imageWidth = Math.min(contentWidth, fullHeight * proportion)
      let imageHeight = imageWidth / proportion
      const available = height - margin - y
      if (imageHeight > available) {
        if (available >= imageHeight * 0.82) {
          imageHeight = available
          imageWidth = available * proportion
        } else {
          newPage()
        }
      }
      const bytes = new Uint8Array(await data.arrayBuffer())
      pdf.addImage(bytes, 'JPEG', (width - imageWidth) / 2, y, imageWidth, imageHeight)
      y += imageHeight + 14
    }
  }
  return pdf.output('blob')
}


