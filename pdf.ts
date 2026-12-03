import { jsPDF } from 'jspdf'
import { canvasBlob, drawRotated, loadImage } from './image'
import { longDate, titleOf, type Note, type Subject } from './model'
import { readScan } from './storage'
import { asset } from './ui'

export type PdfOptions = { paper: 'a4' | 'letter'; smaller: boolean }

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
  pdf.setProperties({ title: notes.length === 1 ? titleOf(notes[0]) : 'Snapstack notes', creator: 'Snapstack' })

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

  for (const [index, note] of notes.entries()) {
    if (index > 0) newPage()
    const subject = subjects.find(item => item.id === note.subjectId)
    write([subject?.name, longDate(note.updatedAt)].filter(Boolean).join('  /  '), 10, true, false, '#4f46e5')
    write(titleOf(note), 25, true)
    if (note.tags.length) write(note.tags.join('   ·   '), 10, false, false, '#625e7b')
    y += 11

    for (const block of note.blocks) {
      if (block.kind === 'text') {
        if (!block.text.trim()) continue
        const prefix = block.style === 'bullet' ? '•  ' : block.style === 'check' ? (block.checked ? '[x]  ' : '[ ]  ') : ''
        write(prefix + block.text, block.style === 'heading' ? 16 : 12, block.style === 'heading', block.style === 'highlight')
        continue
      }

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


