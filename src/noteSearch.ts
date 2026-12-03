import type { TextBlock } from './model'

function searchPattern(query: string) {
  const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(literal, 'giu')
}

export function findText(text: string, query: string) {
  if (!query) return undefined
  const pattern = searchPattern(query)
  const result = pattern.exec(text)
  if (result) return { start: result.index, end: result.index + result[0].length }
}

export function textMatches(blocks: TextBlock[], query: string) {
  if (!query) return []
  return blocks.flatMap(block => {
    const matches: { block: string; start: number; end: number }[] = []
    const pattern = searchPattern(query)
    let found = pattern.exec(block.text)
    while (found) {
      matches.push({ block: block.id, start: found.index, end: pattern.lastIndex })
      found = pattern.exec(block.text)
    }
    return matches
  })
}

export function matchSnippet(text: string, { start, end }: { start: number; end: number }) {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  const nextLine = text.indexOf('\n', end)
  const left = Math.max(lineStart, start - 30)
  const right = Math.min(nextLine === -1 ? text.length : nextLine, end + 42)
  return {
    before: (left > lineStart ? '…' : '') + text.slice(left, start),
    match: text.slice(start, end),
    after: text.slice(end, right) + (right < (nextLine === -1 ? text.length : nextLine) ? '…' : ''),
  }
}
