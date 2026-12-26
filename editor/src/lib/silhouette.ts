// Which part of a picture there is something in, so a click picks the sprite under the pointer and not the empty corner of the
// one in front of it: coarse runs of cells (a cell counts when any pixel of it is not see-through, which also makes thin things
// easy to hit), kept as one path per picture region.

import type { ResolvedSprite } from './spriteImages'
import type { Rect } from './entityVisuals'

/** Below this a pixel counts as empty (soft edges and shadows drawn into a picture). */
const OPAQUE = 40
/** Cells along the longer side of a region. */
const CELLS = 48

/** The filled runs of `alpha` (one byte per pixel of a w x h picture), in pixels. */
export function silhouetteRuns(alpha: (x: number, y: number) => number, w: number, h: number, cell: number): Rect[] {
  const runs: Rect[] = []
  for (let cy = 0; cy < h; cy += cell) {
    const ch = Math.min(cell, h - cy)
    let start = -1
    for (let cx = 0; cx <= w; cx += cell) {
      let full = false
      if (cx < w) {
        const cw = Math.min(cell, w - cx)
        for (let y = cy; y < cy + ch && !full; y++) for (let x = cx; x < cx + cw; x++) if (alpha(x, y) > OPAQUE) { full = true; break }
      }
      if (full && start < 0) start = cx
      if (!full && start >= 0) {
        runs.push({ x: start, y: cy, w: Math.min(w, cx) - start, h: ch })
        start = -1
      }
    }
    if (start >= 0) runs.push({ x: start, y: cy, w: w - start, h: ch })
  }
  return runs
}

const paths = new WeakMap<object, Map<string, Rect[] | null>>()

/** The filled runs of what a sprite shows, in pixels of its region; null when its pixels cannot be read. */
function runsOf({ img, src }: Pick<ResolvedSprite, 'img' | 'src'>): Rect[] | null {
  const key = `${src.x},${src.y},${src.w},${src.h}`
  let known = paths.get(img)
  if (!known) paths.set(img, (known = new Map()))
  const hit = known.get(key)
  if (hit !== undefined) return hit
  let runs: Rect[] | null = null
  try {
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, src.w)
    canvas.height = Math.max(1, src.h)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (ctx) {
      ctx.drawImage(img, src.x, src.y, src.w, src.h, 0, 0, src.w, src.h)
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
      runs = silhouetteRuns((x, y) => data[(y * canvas.width + x) * 4 + 3], canvas.width, canvas.height, Math.max(1, Math.ceil(Math.max(src.w, src.h) / CELLS)))
    }
  } catch {
    // a picture that cannot be read is picked by its box
  }
  known.set(key, runs)
  return runs
}

export interface SilhouetteAt {
  x: number
  y: number
  mirrorX?: boolean
  mirrorY?: boolean
  rotation?: number
}

/** Fills the silhouette of a sprite standing at `at`, in one colour (what Konva finds things under the pointer with). */
export function fillSilhouette(ctx: CanvasRenderingContext2D, sprite: ResolvedSprite, at: SilhouetteAt, color: string): void {
  const { src, dest } = sprite
  const runs = runsOf(sprite)
  ctx.save()
  ctx.fillStyle = color
  ctx.translate(at.x, at.y)
  if (at.rotation) ctx.rotate((at.rotation * Math.PI) / 180)
  const mirrorX = !!at.mirrorX !== sprite.flipX
  ctx.translate(dest.x + (mirrorX ? dest.w : 0), dest.y + (at.mirrorY ? dest.h : 0))
  ctx.scale(mirrorX ? -1 : 1, at.mirrorY ? -1 : 1)
  if (runs) {
    ctx.scale(dest.w / Math.max(1, src.w), dest.h / Math.max(1, src.h))
    // (a little over the edges: scaled neighbours leave no hair between them)
    for (const r of runs) ctx.fillRect(r.x - 0.1, r.y - 0.1, r.w + 0.2, r.h + 0.2)
  } else ctx.fillRect(0, 0, dest.w, dest.h)
  ctx.restore()
}
