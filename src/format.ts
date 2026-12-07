import type { CSSProperties } from 'react'
import type { FontKey, MarkColor, TextBlock, TextColor, TextStyle } from './model'

export const fontLabels: Record<FontKey, string> = {
  sans: 'Clean', round: 'Friendly', poppins: 'Modern', lexend: 'Easy read', atkinson: 'Clear', grotesk: 'Techy',
  serif: 'Classic', book: 'Book', slab: 'Slab', elegant: 'Elegant',
  hand: 'Handwritten', neat: 'Neat hand', script: 'Cursive', comic: 'Casual', mono: 'Code',
}
export const fontStacks: Record<FontKey, string> = {
  sans: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
  round: "'Nunito', 'Inter', system-ui, sans-serif",
  poppins: "'Poppins', 'Inter', system-ui, sans-serif",
  lexend: "'Lexend', 'Inter', system-ui, sans-serif",
  atkinson: "'Atkinson Hyperlegible', 'Inter', system-ui, sans-serif",
  grotesk: "'Space Grotesk', 'Inter', system-ui, sans-serif",
  serif: "'Lora', Georgia, 'Times New Roman', serif",
  book: "'Merriweather', Georgia, 'Times New Roman', serif",
  slab: "'Roboto Slab', Georgia, serif",
  elegant: "'Playfair Display', Georgia, 'Times New Roman', serif",
  hand: "'Caveat', 'Segoe Print', cursive",
  neat: "'Patrick Hand', 'Segoe Print', cursive",
  script: "'Dancing Script', 'Segoe Script', cursive",
  comic: "'Comic Neue', 'Comic Sans MS', cursive",
  mono: "'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace",
}
/** Handwriting faces run small, so they are drawn a little larger to read like the other fonts. */
export const fontScale: Partial<Record<FontKey, number>> = { hand: 1.18, neat: 1.1, script: 1.14 }
/** The PDF only embeds Inter, so each font maps to the closest built-in family. */
export const pdfFamily = (font: FontKey): 'sans' | 'serif' | 'mono' =>
  font === 'mono' ? 'mono' : ['serif', 'book', 'slab', 'elegant'].includes(font) ? 'serif' : 'sans'
export const sizeSteps = [12, 14, 16, 18, 20, 24, 28, 34] as const
export const defaultSize = 16

export const textHex: Record<TextColor, string> = {
  red: '#d93a4a', orange: '#d9731a', green: '#1f9d55', teal: '#0f9aa6', blue: '#2f6fe0', violet: '#7a4de0', pink: '#d63d93', gray: '#6b7280',
}
export const markHex: Record<MarkColor, string> = {
  yellow: '#fff2a8', green: '#c4f0d2', blue: '#c9defc', pink: '#fcd2e8', orange: '#fddcb8', violet: '#e0d3fb',
}
export const colorLabels: Record<string, string> = {
  red: 'Red', orange: 'Orange', green: 'Green', teal: 'Teal', blue: 'Blue', violet: 'Violet', pink: 'Pink', gray: 'Gray', yellow: 'Yellow',
}

export const styleLabels: Record<TextStyle, string> = {
  text: 'Text', heading: 'Heading', subheading: 'Subheading', bullet: 'Bullet list', numbered: 'Numbered list', check: 'Checklist',
  highlight: 'Highlight', quote: 'Quote', callout: 'Callout', code: 'Code', table: 'Table', divider: 'Divider',
}

/** Default size per style, so a heading is large without the person choosing a size. */
export const styleSize: Partial<Record<TextStyle, number>> = { heading: 24, subheading: 19, code: 14 }
export const styleBold: Partial<Record<TextStyle, boolean>> = { heading: true, subheading: true }

export function blockStyle(block: TextBlock, base: { font?: FontKey; size?: number } = {}): CSSProperties {
  const font = block.font ?? (block.style === 'code' ? 'mono' : base.font ?? 'sans')
  const size = block.size ?? styleSize[block.style] ?? base.size ?? defaultSize
  const css: Record<string, string | number> = {
    fontFamily: fontStacks[font],
    fontSize: size + 'px',
    textAlign: block.align ?? 'left',
  }
  if (fontScale[font]) css.fontSize = Math.round(size * fontScale[font]!) + 'px'
  if (block.bold ?? styleBold[block.style]) css.fontWeight = 700
  if (block.italic) css.fontStyle = 'italic'
  const lines = [block.underline && 'underline', block.strike && 'line-through'].filter(Boolean)
  if (lines.length) css.textDecoration = lines.join(' ')
  if (block.color) css.color = textHex[block.color]
  if (block.mark) { css.background = markHex[block.mark]; if (!block.color) css.color = '#1c1e22' }
  return css as CSSProperties
}

/** Number shown beside numbered-list blocks: counts consecutive numbered blocks, honoring an explicit start. */
export function numbering(blocks: { kind: string; style?: string; num?: number }[]): Map<number, number> {
  const out = new Map<number, number>()
  let n = 0
  blocks.forEach((block, i) => {
    if (block.kind === 'text' && block.style === 'numbered') {
      n = block.num && n === 0 ? block.num : n + 1
      out.set(i, n)
    } else n = 0
  })
  return out
}

export const subjectHex: Record<string, string> = { violet: '#8b5cf6', blue: '#3b82f6', mint: '#10b981', peach: '#fb923c', pink: '#ec4899' }
