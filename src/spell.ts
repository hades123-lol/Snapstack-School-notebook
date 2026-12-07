import nspell from 'nspell'

type Speller = ReturnType<typeof nspell>

// Common Filipino and study words that an English dictionary would flag as errors.
const extra = (
  'ang ng mga sa ay na at ito iyon iyan para kung ako ikaw siya kami tayo kayo sila hindi oo opo may mayroon wala mas pa din rin ' +
  'lang naman kasi dahil pero kaya upang bawat lahat ilan bago pagkatapos habang noong ngayon bukas kahapon araw gabi umaga ' +
  'aralin guro paaralan mag-aaral kabanata talata pangungusap salita wika kasaysayan agham araling panlipunan sanaysay tula ' +
  'halimbawa kahulugan paliwanag layunin gawain pagsusulit takdang-aralin tanong sagot tama mali ' +
  'nasa nang kay ni sina nina namin natin ninyo nila akin iyo kanya amin atin inyo kanila ' +
  'wikang pambansa pilipinas pilipino filipino tagalog bayan lungsod lalawigan barangay ' +
  'kaysa tungkol mula hanggang ayon sapagkat samantala gayunpaman kundi subalit ngunit ' +
  'mitochondria ribosome ribosomes chloroplast chloroplasts photosynthesis cytoplasm eukaryotic prokaryotic ' +
  'quizlet powerpoint wifi online offline email username'
).split(' ')

let loading: Promise<Speller> | undefined

export function loadSpeller(): Promise<Speller> {
  loading ??= (async () => {
    const [aff, dic] = await Promise.all([import('./data/en.aff?raw'), import('./data/en.dic?raw')])
    const speller = nspell(aff.default, dic.default)
    for (const word of extra) speller.add(word)
    return speller
  })().catch(error => { loading = undefined; throw error })
  return loading
}

// Letters a camera or a blurry photo commonly confuses, as pairs that cost little to swap.
const confusable: [string, string][] = [
  ['l', 'i'], ['l', '1'], ['i', '1'], ['i', 'j'], ['l', 't'], ['o', '0'], ['o', 'c'], ['o', 'e'], ['o', 'a'], ['s', '5'],
  ['b', 'h'], ['b', '6'], ['u', 'v'], ['c', 'e'], ['n', 'r'], ['n', 'h'], ['m', 'n'], ['t', 'f'], ['g', 'q'], ['g', '9'],
  ['z', '2'], ['d', 'a'], ['k', 'h'], ['y', 'v'], ['p', 'q'], ['f', 'r'], ['e', 's'], ['a', 'e'],
]
const cheap = new Map<string, number>()
for (const [a, b] of confusable) { cheap.set(a + b, .45); cheap.set(b + a, .45) }
const clusters: [string, string][] = [['rn', 'm'], ['vv', 'w'], ['cl', 'd'], ['ii', 'u'], ['li', 'h'], ['ri', 'n'], ['nn', 'm']]

function simplify(text: string) {
  let result = text
  for (const [pair, letter] of clusters) result = result.split(pair).join(letter)
  return result
}

export function ocrDistance(original: string, candidate: string) {
  const a = original.toLowerCase()
  const b = candidate.toLowerCase()
  if (a === b) return 0
  if (simplify(a) === simplify(b)) return .5
  let before: number[] = []
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j * .9)
  for (let i = 1; i <= a.length; i++) {
    const row = [i * .9]
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1]
      row[j] = Math.min(
        previous[j] + .9,
        row[j - 1] + .9,
        previous[j - 1] + (same ? 0 : (cheap.get(a[i - 1] + b[j - 1]) ?? 1.1)),
        i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? before[j - 2] + .7 : Infinity,
      )
    }
    before = previous
    previous = row
  }
  return previous[b.length]
}

function matchCase(source: string, replacement: string) {
  if (source === source.toUpperCase() && source.length > 1) return replacement.toUpperCase()
  if (/^\p{Lu}/u.test(source)) return replacement[0].toUpperCase() + replacement.slice(1)
  return replacement
}

/** Suggest a repair for one uncertain word. Returns undefined when the word should stay as read. */
export function repairWord(speller: Speller, token: string, confidence: number): string | undefined {
  if (confidence >= 82 || token.length < 3 || token.length > 24) return
  const hasDigit = /\d/u.test(token)
  const lettersOnly = token.replace(/[^\p{L}]/gu, '')
  if (hasDigit && lettersOnly.length < 2) return
  if (!hasDigit && speller.correct(token)) return
  if (!hasDigit && speller.correct(token.toLowerCase())) return
  if (!hasDigit && /^\p{Lu}/u.test(token) && confidence >= 58 && token.slice(1) === token.slice(1).toLowerCase() && token.length > 5) return
  if (token === token.toUpperCase() && token.length <= 5 && !hasDigit) return
  if (hasDigit) {
    // Mixed letters and digits are usually a misread (hel1o), unless they look like a unit or formula.
    if (/^\d+(?:st|nd|rd|th|s|x|k|m|kg|cm|mm|ml|g)$/iu.test(token) || /^[A-Z][a-z]?\d+$/u.test(token) || /^[A-Z]\d?[A-Z]\d?/u.test(token)) return
    const swapped = token.replace(/0/g, 'o').replace(/1/g, 'l').replace(/5/g, 's').replace(/8/g, 'b').replace(/6/g, 'b').replace(/2/g, 'z')
    if (speller.correct(swapped.toLowerCase())) return matchCase(token, swapped)
    const alt = token.replace(/1/g, 'i').replace(/0/g, 'o').replace(/5/g, 's')
    if (speller.correct(alt.toLowerCase())) return alt
    return
  }
  const candidates = speller.suggest(token.toLowerCase()).filter(word => /^\p{L}+$/u.test(word) && Math.abs(word.length - token.length) <= 2)
  const scored = candidates.map(word => ({ word, cost: ocrDistance(token, word) })).sort((a, b) => a.cost - b.cost)
  const best = scored[0]
  if (!best) return
  const limit = confidence < 55 ? 1.45 : 1.05
  if (best.cost > limit) return
  if (scored[1] && scored[1].cost - best.cost < .15 && scored[1].cost <= limit) return
  return matchCase(token, best.word)
}

/** Up to three likely readings for a word the scanner was unsure about, nearest first. */
export function suggestWords(speller: Speller, token: string): string[] {
  const lower = token.toLowerCase()
  const found = speller.suggest(lower).filter(word => /^[\p{L}'-]+$/u.test(word) && word.toLowerCase() !== lower && Math.abs(word.length - token.length) <= 3)
  return found.map(word => ({ word, cost: ocrDistance(token, word) })).sort((a, b) => a.cost - b.cost).slice(0, 3)
    .map(({ word }) => matchCase(token, word))
}
