// Small text repairs for common recognition slips. Everything here is conservative.

export function tidyLine(text: string): string {
  let value = text.normalize('NFC')
    .replace(/[ \t]+/gu, ' ')
    .replace(/[“”„]/gu, '"')
    .replace(/[‘’‚`´]/gu, '’')
    .replace(/\s+([,.;:!?%)\]])/gu, '$1')
    .replace(/([(\[])\s+/gu, '$1')
    .replace(/(?<=\p{L})\s*\|\s*(?=\p{L})/gu, ' ')
    .replace(/^[|¦]\s*(?=\p{L})/u, '')
    .replace(/\s*[|¦]$/u, '')
    .replace(/(^|\s)[|¦l1](?=\s+(?:am|have|can|will|was|think|know|need|do|did|would|should|could|see|like|use|got|get|must|may|might)\b)/gu, '$1I')
    .replace(/(^|\s)[|¦](?=\s)/gu, '$1I')
    .replace(/\s{2,}/gu, ' ')
    .trim()
  value = value.replace(/\b(\p{L}+)\s*-\s*(\p{L}+)\b/gu, (whole, a: string, b: string) => /\s-\s/u.test(whole) ? whole : a + '-' + b)
  return value
}

export function isNoise(text: string) {
  const letters = text.match(/[\p{L}\p{N}]/gu)?.length ?? 0
  const symbols = text.replace(/[\p{L}\p{N}\s]/gu, '').length
  return letters === 0 || (letters < 3 && symbols >= letters * 2) || /^[^\p{L}\p{N}]*[\p{L}\p{N}]?[^\p{L}\p{N}]*$/u.test(text)
}
