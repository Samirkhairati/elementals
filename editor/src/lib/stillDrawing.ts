// While a map animates (animated tiles, shaders that move, clouds) its canvas is drawn many times a second, tile by tile, though most
// of its layers look the same each time. A layer drawn twice in a row under the same circumstances is kept as a picture of the screen
// it covers, and that is drawn until something about it changes. A pan, a zoom or an edit changes it each time, so nothing is kept then.

/** The part of the canvas a drawing covers, in the units it draws in. */
export interface StillBox {
  x: number
  y: number
  w: number
  h: number
}

interface Still {
  /** What it was drawn from, compared one by one. */
  from: readonly unknown[]
  picture: HTMLCanvasElement | null
  /** When it was drawn last. */
  used: number
}

/** All kept pictures together (4 bytes each). What finds no room is drawn as if there were no pictures. */
const MAX_PIXELS = 48_000_000
/** A picture nobody drew for this long (the map stands still, is hidden or closed) is given back. */
export const STILL_MS = 10_000
const kept = new Map<string, Still>()
let pixels = 0
let sweep: ReturnType<typeof setTimeout> | undefined

function forget(id: string): void {
  const picture = kept.get(id)?.picture
  if (picture) pixels -= picture.width * picture.height
  kept.delete(id)
}

function sweepLater(): void {
  sweep ??= setTimeout(() => {
    sweep = undefined
    const old = performance.now() - STILL_MS
    for (const [id, s] of kept) if (s.used <= old) forget(id)
    if (kept.size > 0) sweepLater()
  }, STILL_MS)
}

/** `draw`, or the picture kept of it. `id`: whose drawing; `from`: everything it depends on besides the place of the canvas. */
export function drawStill(ctx: CanvasRenderingContext2D, id: string, from: readonly unknown[], box: StillBox, draw: (ctx: CanvasRenderingContext2D) => void): void {
  const m = ctx.getTransform()
  // (turned, or see-through where tiles may overlap: not the same as a picture of it)
  if (m.b !== 0 || m.c !== 0 || ctx.globalAlpha !== 1) return draw(ctx)
  const all = [...from, m.a, m.d, m.e, m.f, ctx.canvas.width, ctx.canvas.height, box.x, box.y, box.w, box.h]
  const still = kept.get(id)
  if (!still || still.from.length !== all.length || still.from.some((v, i) => v !== all[i])) {
    forget(id)
    kept.set(id, { from: all, picture: null, used: performance.now() })
    sweepLater()
    return draw(ctx)
  }
  still.used = performance.now()
  if (!still.picture) {
    // From the canvas' own corner, though the box may begin further in: a pixel that falls between two of a tile then goes the same way.
    const w = Math.min(ctx.canvas.width, Math.ceil((box.x + box.w) * m.a + m.e))
    const h = Math.min(ctx.canvas.height, Math.ceil((box.y + box.h) * m.d + m.f))
    if (w < 1 || h < 1 || pixels + w * h > MAX_PIXELS) return draw(ctx)
    const picture = document.createElement('canvas')
    picture.width = w
    picture.height = h
    const on = picture.getContext('2d')
    if (!on) return draw(ctx)
    on.imageSmoothingEnabled = ctx.imageSmoothingEnabled
    on.setTransform(m.a, 0, 0, m.d, m.e, m.f)
    draw(on)
    still.picture = picture
    pixels += w * h
  }
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(still.picture, 0, 0)
  ctx.restore()
}

/** How much is kept: drawings that have a picture. */
export const stillCount = (): number => [...kept.values()].filter((s) => s.picture).length

/** Forgets every kept drawing. */
export function clearStill(): void {
  clearTimeout(sweep)
  sweep = undefined
  kept.clear()
  pixels = 0
}
