// Brush masks as pictures: the strokes of a brush part painted into one channel of the texture the shader reads. Painted once per
// set of strokes and remembered: a marquee dragged next to them, a colour changed or the same look on many tile layers paints
// nothing again, and a stroke added to others only paints itself. Pure.

import type { BrushStroke } from './types.ts'

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Brush texture edge for a mask space of this size: one texel per two pixels, 64..1024. */
export const brushResolution = (w: number, h: number): number => Math.min(1024, Math.max(64, Math.ceil(Math.max(w, h) / 2)))

/** FNV-1a of a string, base 36. */
export function hashString(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

const strokeKeys = new WeakMap<BrushStroke, string>()
/** Names a stroke by what it is (strokes are never mutated, so each one is read once). */
function strokeKey(s: BrushStroke): string {
  let key = strokeKeys.get(s)
  if (key === undefined) {
    const text = JSON.stringify(s)
    strokeKeys.set(s, (key = `${hashString(text)}.${text.length}.${s.points.length}`))
  }
  return key
}

const strokesKeys = new WeakMap<readonly BrushStroke[], string>()
/** Names a list of strokes: equal strokes, equal name. */
export function strokesKey(strokes: readonly BrushStroke[]): string {
  let key = strokesKeys.get(strokes)
  if (key === undefined) strokesKeys.set(strokes, (key = strokes.map(strokeKey).join(',')))
  return key
}

/** The points of a path (x0, y0, x1, y1...) without the ones that lie within `tolerance` of a line through the others. */
function simplified(p: readonly number[], tolerance: number): number[] {
  const count = p.length >> 1
  if (count <= 2) return p.slice(0, count * 2)
  const keep = new Uint8Array(count)
  keep[0] = keep[count - 1] = 1
  const open = [0, count - 1]
  while (open.length > 0) {
    const to = open.pop()!
    const from = open.pop()!
    const ax = p[from * 2], ay = p[from * 2 + 1]
    const dx = p[to * 2] - ax, dy = p[to * 2 + 1] - ay
    const length2 = dx * dx + dy * dy
    let far = tolerance * tolerance
    let at = -1
    for (let i = from + 1; i < to; i++) {
      const px = p[i * 2] - ax, py = p[i * 2 + 1] - ay
      const t = length2 > 0 ? Math.min(1, Math.max(0, (px * dx + py * dy) / length2)) : 0
      const ex = px - t * dx, ey = py - t * dy
      const d = ex * ex + ey * ey
      if (d > far) {
        far = d
        at = i
      }
    }
    if (at < 0) continue
    keep[at] = 1
    open.push(from, at, at, to)
  }
  const out: number[] = []
  for (let i = 0; i < count; i++) if (keep[i]) out.push(p[i * 2], p[i * 2 + 1])
  return out
}

/**
 * Adds one stroke to what is painted (`res` x `res` texels covering a `w` x `h` space, 0..1). A stroke covers evenly at its flow
 * however often it crosses itself; strokes add up, erasers take away. `near` is scratch room of the same size.
 */
function paintStroke(s: BrushStroke, w: number, h: number, res: number, painted: Float32Array, near: Float32Array): void {
  const texW = Math.max(1, w) / res
  const texH = Math.max(1, h) / res
  const r = Math.max(0.5, s.size)
  const r2 = r * r
  const p = simplified(s.points, Math.min(texW, texH) * 0.25)
  if (p.length < 2) return
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
  for (let i = 0; i < p.length; i += 2) {
    left = Math.min(left, p[i])
    right = Math.max(right, p[i])
    top = Math.min(top, p[i + 1])
    bottom = Math.max(bottom, p[i + 1])
  }
  const colOf = (x: number) => Math.min(res - 1, Math.max(0, Math.floor(x / texW)))
  const rowOf = (y: number) => Math.min(res - 1, Math.max(0, Math.floor(y / texH)))
  if (right + r < 0 || bottom + r < 0 || left - r > w || top - r > h) return
  const x0 = colOf(left - r), x1 = colOf(right + r), y0 = rowOf(top - r), y1 = rowOf(bottom + r)
  for (let y = y0; y <= y1; y++) near.fill(r2, y * res + x0, y * res + x1 + 1)
  // the distance (squared) from each texel to the nearest piece of the path
  for (let i = p.length === 2 ? 0 : 2; i < p.length; i += 2) {
    const ax = p[Math.max(0, i - 2)], ay = p[Math.max(1, i - 1)]
    const dx = p[i] - ax, dy = p[i + 1] - ay
    const length2 = dx * dx + dy * dy
    const inv = length2 > 0 ? 1 / length2 : 0
    const c0 = colOf(Math.min(ax, p[i]) - r), c1 = colOf(Math.max(ax, p[i]) + r)
    const r0 = rowOf(Math.min(ay, p[i + 1]) - r), r1 = rowOf(Math.max(ay, p[i + 1]) + r)
    for (let row = r0; row <= r1; row++) {
      const py = (row + 0.5) * texH - ay
      let k = row * res + c0
      for (let col = c0; col <= c1; col++, k++) {
        const px = (col + 0.5) * texW - ax
        let t = (px * dx + py * dy) * inv
        t = t < 0 ? 0 : t > 1 ? 1 : t
        const ex = px - t * dx, ey = py - t * dy
        const d = ex * ex + ey * ey
        if (d < near[k]) near[k] = d
      }
    }
  }
  const inner = r * (1 - s.feather)
  const inner2 = inner * inner
  for (let y = y0; y <= y1; y++) {
    for (let k = y * res + x0, end = y * res + x1; k <= end; k++) {
      const d2 = near[k]
      if (d2 >= r2) continue
      const a = (d2 <= inner2 ? 1 : 1 - smooth(inner, r, Math.sqrt(d2))) * s.flow
      painted[k] = s.erase ? painted[k] * (1 - a) : painted[k] + a * (1 - painted[k])
    }
  }
}

/** Strokes painted on their own, 0..1 per texel. */
interface Raster {
  strokes: readonly BrushStroke[]
  w: number
  h: number
  res: number
  painted: Float32Array
}
/** The last ones painted, newest last. */
const rasters: Raster[] = []
const RASTERS_KEPT = 6
let scratch = new Float32Array(0)

function raster(strokes: readonly BrushStroke[], w: number, h: number, res: number): Float32Array {
  let base: Raster | undefined
  for (const r of rasters) {
    if (r.w !== w || r.h !== h || r.res !== res || r.strokes.length > strokes.length || (base && r.strokes.length <= base.strokes.length)) continue
    if (r.strokes.every((s, i) => s === strokes[i] || strokeKey(s) === strokeKey(strokes[i]))) base = r
  }
  if (base && base.strokes.length === strokes.length) return base.painted
  const painted = base ? base.painted.slice() : new Float32Array(res * res)
  if (scratch.length < res * res) scratch = new Float32Array(res * res)
  for (let i = base?.strokes.length ?? 0; i < strokes.length; i++) paintStroke(strokes[i], w, h, res, painted, scratch)
  rasters.push({ strokes, w, h, res, painted })
  if (rasters.length > RASTERS_KEPT) rasters.shift()
  return painted
}

/** One brush part: its strokes and the size of the space they lie in. */
export interface BrushPart {
  strokes: readonly BrushStroke[]
  w: number
  h: number
}

export interface BrushTexture {
  /** Stable for equal strokes: a cache key. */
  key: string
  size: number
  /** RGBA, one part per channel. */
  data: Uint8Array
}
const textures = new Map<string, BrushTexture>()
const TEXTURES_KEPT = 6

/** Up to four brush parts as one texture; equal parts give the same object. */
export function brushTexture(parts: readonly BrushPart[]): BrushTexture {
  const size = Math.max(...parts.map((b) => brushResolution(b.w, b.h)))
  const key = `${size}|${parts.map((b) => `${b.w}x${b.h}:${strokesKey(b.strokes)}`).join('|')}`
  let t = textures.get(key)
  if (t) {
    textures.delete(key)
  } else {
    const data = new Uint8Array(size * size * 4)
    parts.forEach((b, channel) => {
      const painted = raster(b.strokes, b.w, b.h, size)
      for (let i = 0, o = channel; i < painted.length; i++, o += 4) data[o] = painted[i] * 255 + 0.5
    })
    t = { key: hashString(key) + key.length.toString(36), size, data }
  }
  textures.set(key, t)
  if (textures.size > TEXTURES_KEPT) textures.delete(textures.keys().next().value!)
  return t
}
