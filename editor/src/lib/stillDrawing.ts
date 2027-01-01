// While a map animates (animated tiles, shaders that move, clouds) its canvas is drawn many times a second, tile by tile, though most
// of its layers look the same each time. A layer drawn twice in a row under the same circumstances is kept as a picture of the screen
// it covers and a little around it, and that is drawn until something about it changes. A zoom or an edit does; a pan only slides it.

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
  /** Where the map was then, what the picture holds, and its corner on the canvas. */
  at: { e: number; f: number }
  of: StillBox
  left: number
  top: number
  /** When it was drawn last. */
  used: number
}

/** All kept pictures together (4 bytes each). What finds no room is drawn as if there were no pictures. */
const MAX_PIXELS = 48_000_000
/** A picture nobody drew for this long (the map stands still, is hidden or closed) is given back. */
export const STILL_MS = 10_000
/** How far past the view a picture reaches, canvas pixels. */
const MARGIN = 192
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

const shifted = (from: number, to: number): number | null => {
  const by = Math.round(to - from)
  return Math.abs(to - from - by) < 1e-3 ? by : null
}

/**
 * `draw`, or the picture kept of it. `id`: whose drawing; `from`: everything it depends on besides the place of the canvas; `box`: what of
 * it is in view, `all`: all there is of it (in the units it draws in). `draw` gets the box to draw. The picture reaches past the view on
 * every side, so while the map is panned (by whole pixels, as the pointer moves) it only slides along.
 */
export function drawStill(ctx: CanvasRenderingContext2D, id: string, from: readonly unknown[], box: StillBox, all: StillBox, draw: (ctx: CanvasRenderingContext2D, box: StillBox) => void): void {
  const m = ctx.getTransform()
  // (turned, or see-through where tiles may overlap: not the same as a picture of it)
  if (m.b !== 0 || m.c !== 0 || ctx.globalAlpha !== 1) return draw(ctx, box)
  const now = [...from, m.a, m.d]
  const still = kept.get(id)
  const dx = still ? shifted(still.at.e, m.e) : null
  const dy = still ? shifted(still.at.f, m.f) : null
  if (!still || dx === null || dy === null || still.from.length !== now.length || still.from.some((v, i) => v !== now[i])) {
    forget(id)
    kept.set(id, { from: now, at: { e: m.e, f: m.f }, picture: null, of: box, left: 0, top: 0, used: performance.now() })
    sweepLater()
    return draw(ctx, box)
  }
  still.used = performance.now()
  if (!still.picture || !holds(still.of, box)) {
    const room = { x: MARGIN / m.a, y: MARGIN / m.d }
    const x = Math.max(all.x, box.x - room.x)
    const y = Math.max(all.y, box.y - room.y)
    const of = { x, y, w: Math.min(all.x + all.w, box.x + box.w + room.x) - x, h: Math.min(all.y + all.h, box.y + box.h + room.y) - y }
    // On whole pixels of the canvas: an edge that falls between two of them then goes the same way on the picture.
    const left = Math.floor(of.x * m.a + m.e)
    const top = Math.floor(of.y * m.d + m.f)
    const w = Math.ceil((of.x + of.w) * m.a + m.e) - left
    const h = Math.ceil((of.y + of.h) * m.d + m.f) - top
    const old = still.picture
    still.picture = null
    if (old) pixels -= old.width * old.height
    if (w < 1 || h < 1 || pixels + w * h > MAX_PIXELS) return draw(ctx, box)
    const picture = old ?? document.createElement('canvas')
    // (setting the size clears it)
    picture.width = w
    picture.height = h
    const on = picture.getContext('2d')
    if (!on) return draw(ctx, box)
    on.imageSmoothingEnabled = ctx.imageSmoothingEnabled
    on.setTransform(m.a, 0, 0, m.d, m.e - left, m.f - top)
    draw(on, of)
    Object.assign(still, { picture, of, left, top, at: { e: m.e, f: m.f } })
    pixels += w * h
  }
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(still.picture!, still.left + Math.round(m.e - still.at.e), still.top + Math.round(m.f - still.at.f))
  ctx.restore()
}

const holds = (a: StillBox, b: StillBox): boolean => a.x <= b.x + 1e-6 && a.y <= b.y + 1e-6 && a.x + a.w >= b.x + b.w - 1e-6 && a.y + a.h >= b.y + b.h - 1e-6

/** How much is kept: drawings that have a picture. */
export const stillCount = (): number => [...kept.values()].filter((s) => s.picture).length

/** Forgets every kept drawing. */
export function clearStill(): void {
  clearTimeout(sweep)
  sweep = undefined
  kept.clear()
  pixels = 0
}
