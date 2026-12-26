// Grid lines on the canvas that are all equally thick at every zoom: each covers whole screen pixels. (A line drawn at a map
// position falls between two pixels at most zooms and is smeared over both, some lines more than others.)

export interface GridLines {
  /** Where the grid is drawn, in map pixels. */
  x0: number
  y0: number
  x1: number
  y1: number
  stepX: number
  stepY?: number
  /** Where a line of the grid is (default: at 0). */
  offsetX?: number
  offsetY?: number
}

interface LineStyle {
  color: string
  /** Screen pixels a CSS pixel has (the canvas' pixel ratio): the line is one CSS pixel thick, in whole pixels. */
  ratio: number
  /** The line's own thickness left of / above its place instead of right of / below it: a pair of lines side by side. */
  before?: boolean
  /** Dashes and gaps in CSS pixels, staying where they are on the map while it is panned. */
  dash?: readonly [number, number]
}

/** The places of the lines of one direction on the screen: from `from` to `to` in map pixels, `scale` and `shift` of the canvas. */
export function linePixels(from: number, to: number, step: number, offset: number, scale: number, shift: number): number[] {
  const out: number[] = []
  for (let i = Math.ceil((from - offset) / step - 1e-6); i * step + offset <= to + 1e-6; i++) out.push(Math.round((i * step + offset) * scale + shift))
  return out
}

/** Draws a grid with the canvas' current zoom and pan (no rotation). */
export function drawGridLines(ctx: CanvasRenderingContext2D, grid: GridLines, style: LineStyle): void {
  const m = ctx.getTransform()
  const { x0, y0, x1, y1, stepX, stepY = stepX, offsetX = 0, offsetY = 0 } = grid
  const px = Math.max(1, Math.round(style.ratio))
  const left = Math.round(x0 * m.a + m.e)
  const right = Math.round(x1 * m.a + m.e)
  const top = Math.round(y0 * m.d + m.f)
  const bottom = Math.round(y1 * m.d + m.f)
  const back = style.before ? px : 0
  const columns = linePixels(x0, x1, stepX, offsetX, m.a, m.e)
  const rows = linePixels(y0, y1, stepY, offsetY, m.d, m.f)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.beginPath()
  if (style.dash) {
    ctx.strokeStyle = style.color
    ctx.lineWidth = px
    ctx.setLineDash(style.dash.map((d) => d * px))
    const line = (from: number, ax: number, ay: number, bx: number, by: number) => {
      ctx.lineDashOffset = from
      ctx.beginPath()
      ctx.moveTo(ax, ay)
      ctx.lineTo(bx, by)
      ctx.stroke()
    }
    for (const x of columns) line(top - Math.round(m.f), x - back + px / 2, top, x - back + px / 2, bottom)
    for (const y of rows) line(left - Math.round(m.e), left, y - back + px / 2, right, y - back + px / 2)
  } else {
    // one path, so the crossings are painted once
    ctx.fillStyle = style.color
    for (const x of columns) ctx.rect(x - back, top, px, bottom - top)
    for (const y of rows) ctx.rect(left, y - back, right - left, px)
    ctx.fill()
  }
  ctx.restore()
}
