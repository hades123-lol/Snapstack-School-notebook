import type { Line, Page, Word } from 'tesseract.js'

export type ScanWord = Pick<Word, 'text' | 'confidence' | 'bbox'>
export type ScanLine = Pick<Line, 'text' | 'confidence' | 'bbox'> & { words: ScanWord[] }
export type ScanPage = Pick<Page, 'text' | 'confidence' | 'rotateRadians'> & {
  blocks: { paragraphs: { lines: ScanLine[] }[] }[] | null
}
