type Rule = { position: number; start: number; end: number }

export function removeTableRules(surface: HTMLCanvasElement, context: CanvasRenderingContext2D) {
  const { width, height } = surface
  const pixels = context.getImageData(0, 0, width, height)
  const { data } = pixels
  function collect(vertical: boolean): Rule[] {
    const across = vertical ? width : height
    const length = vertical ? height : width
    const rules: Rule[] = []
    for (let position = 0; position < across; position++) {
      let start = 0
      for (let i = 0; i <= length; i++) {
        const pixel = (vertical ? i * width + position : position * width + i) * 4
        if (i < length && data[pixel] + data[pixel + 1] + data[pixel + 2] < 405) continue
        if (i - start >= length * .34) rules.push({ position, start, end: i })
        start = i + 1
      }
    }
    return rules
  }
  const horizontal = collect(false)
  if (!horizontal.length || horizontal.length > height * .09) return false
  const vertical = collect(true)
  if (!vertical.length || vertical.length > width * .09) return false
  const bandCount = (rules: Rule[]) => rules.filter((rule, i) => !i || rule.position - rules[i - 1].position > 2).length
  const rows = horizontal.filter(row => vertical.some(col => col.position >= row.start && col.position < row.end
    && row.position >= col.start && row.position < col.end))
  const columns = vertical.filter(col => rows.some(row => col.position >= row.start && col.position < row.end
    && row.position >= col.start && row.position < col.end))
  if (bandCount(rows) < 3 || bandCount(columns) < 3) return false

  for (const [items, vertical] of [[rows, false], [columns, true]] as const) {
    for (const { position, start, end } of items) {
      for (let i = start; i < end; i++) {
        for (let edge = -1; edge <= 1; edge++) {
          const stroke = position + edge
          if (stroke < 0 || stroke >= (vertical ? width : height)) continue
          const pixel = (vertical ? i * width + stroke : stroke * width + i) * 4
          data[pixel] = data[pixel + 1] = data[pixel + 2] = 255
        }
      }
    }
  }
  context.putImageData(pixels, 0, 0)
  return true
}
