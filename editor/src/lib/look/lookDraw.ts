// Drawing with looks on the editor canvas: graded pictures (cached per look and placement), graded tile layers
// (the visible part and a margin, at map-pixel resolution), and the placement maths the game uses too (shared/look/shader.ts).

import { pictureSubject, WORLD_SUBJECT, type LookPlacement } from '../../../../shared/look/shader'
import type { CompiledLook, LookLayer } from '../../../../shared/look/compile'
import type { ShaderInfo, ShaderUse } from '../../../../shared/look/index'
import { lookGL, type KeptPicture, type LookGL, type ShaderPass } from './lookGL'
import { getLookDraft, onLookDraft } from './lookDraft'
import { compileCached } from './lookSubjects'
import { getLookLibrary } from './lookLibrary'
import { getLookView, type LookViewState } from './lookView'

type Box = { x: number; y: number; w: number; h: number }

/** The time animated shaders and grain see (frozen at 0 unless the view animates). */
export const lookTime = (view: LookViewState = getLookView()): number => (view.animate ? performance.now() / 1000 : 0)

/** The mask preview of something drawn, when the mask being edited is one of a look it is drawn with (`masked`). */
export function previewFor(masked: boolean, compiled: CompiledLook, view: LookViewState = getLookView()): LookPlacement['preview'] {
  const m = view.mask
  if (!m || !masked || view.tuning || view.overlay === 'off') return null
  const index = compiled.maskIndex[m.maskId]
  return index === undefined ? null : { mask: index, mode: view.overlay === 'bw' ? 'bw' : 'overlay' }
}

/** The shader passes of a compiled look, each kept to its mask (shaders the library does not have are skipped). */
export function shaderPasses(compiled: CompiledLook, uvToWorld: [number, number, number, number], time: number, subject: LookPlacement['subject'] = WORLD_SUBJECT): ShaderPass[] {
  const lib = getLookLibrary().shaders
  return compiled.shaders.flatMap((u) => {
    const info: ShaderInfo | undefined = lib.find((s) => s.id === u.shader)
    return info ? [{ info, params: u.params, uvToWorld, time, ...(u.mask === undefined ? {} : { mask: { compiled, index: u.mask, subject } }) }] : []
  })
}

/** A number per shader list (the library replaces the list on every change): cached results made with older shaders miss. */
const libIds = new WeakMap<readonly ShaderInfo[], number>()
let nextLibId = 0
function libVersion(shaders: readonly ShaderInfo[]): number {
  let v = libIds.get(shaders)
  if (v === undefined) {
    v = ++nextLibId
    libIds.set(shaders, v)
  }
  return v
}

export const shadersAnimated = (uses: readonly ShaderUse[]): boolean => {
  const lib = getLookLibrary().shaders
  return uses.some((u) => lib.find((s) => s.id === u.shader)?.animated)
}

export const readsLight = (compiled: CompiledLook): boolean => compiled.light || shadersReadLight(compiled.shaders)

const shadersReadLight = (uses: readonly ShaderUse[]): boolean => {
  const lib = getLookLibrary().shaders
  return uses.some((u) => lib.find((s) => s.id === u.shader)?.light)
}

let animatedDrawn = false

/** The look changes with time on the canvas (animated shader or grain while the view animates); marks the draw. */
export function movesWithTime(compiled: CompiledLook, view: LookViewState = getLookView()): boolean {
  const moves = view.animate && (compiled.grain[2] > 0 || shadersAnimated(compiled.shaders))
  if (moves) animatedDrawn = true
  return moves
}

let lightRead = false

/** The drawn look may not be kept for the next draw: it moves with time, or reads the light map (which changes on its own). */
function drawnFresh(compiled: CompiledLook, view: LookViewState): boolean {
  const light = readsLight(compiled)
  if (light) lightRead = true
  return movesWithTime(compiled, view) || light
}

/** The same without forgetting it. */
export const lightIsRead = (): boolean => lightRead

/** Whether a picture or layer drawn since the last call read the light map: it saw the one of the draw before. */
export function takeLightRead(): boolean {
  const read = lightRead
  lightRead = false
  return read
}

/** Something drawn moves with time by itself (the light of the map). */
export function noteAnimated(): void {
  animatedDrawn = true
}

/** Whether anything drawn since the last call moved with time (the canvas only redraws every frame while it did). */
export function takeAnimatedDrawn(): boolean {
  const drawn = animatedDrawn
  animatedDrawn = false
  return drawn
}

// ── pictures ───────────────────────────────────────────────────────────────────────────────────────

let scratch: HTMLCanvasElement | null = null
function scratchCanvas(w: number, h: number): CanvasRenderingContext2D {
  scratch ??= document.createElement('canvas')
  if (scratch.width !== w) scratch.width = w
  if (scratch.height !== h) scratch.height = h
  const ctx = scratch.getContext('2d')!
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.imageSmoothingEnabled = false
  return ctx
}

const pictureCache = new Map<string, { canvas: HTMLCanvasElement; pad: number }>()
let cachedPixels = 0
const CACHE_PIXELS = 48_000_000

function remember(key: string, entry: { canvas: HTMLCanvasElement; pad: number }) {
  pictureCache.set(key, entry)
  cachedPixels += entry.canvas.width * entry.canvas.height
  while (cachedPixels > CACHE_PIXELS && pictureCache.size > 1) {
    const [k, old] = pictureCache.entries().next().value!
    cachedPixels -= old.canvas.width * old.canvas.height
    pictureCache.delete(k)
  }
}

export interface PictureDraw {
  img: CanvasImageSource
  /** Source rectangle (the picture's own pixels). */
  src: Box
  /** Where it is drawn, in map pixels, before mirroring. */
  box: Box
  mirrorX: boolean
  mirrorY: boolean
  opacity?: number
  /** Picture key (graphic / asset + crop) for the cache. */
  key: string
}

/**
 * Draws a picture with its looks (own look in its own pixels, layer look in map pixels). Returns false when there is
 * nothing to grade (the caller draws it plainly).
 */
export function drawGradedPicture(ctx: CanvasRenderingContext2D, p: PictureDraw, stack: LookLayer[], masked: boolean, mapSize: { w: number; h: number }): boolean {
  const view = getLookView()
  if (!view.enabled || stack.length === 0) return false
  const gl = lookGL()
  if (!gl) return false
  const own = { w: p.src.w, h: p.src.h }
  const compiled = compileCached(stack, { subjectSize: own, mapSize })
  if (compiled.neutral && compiled.shaders.length === 0) return false
  const lib = getLookLibrary().shaders
  const pad = Math.max(0, ...compiled.shaders.map((u) => lib.find((s) => s.id === u.shader)?.pad ?? 0))
  // padding in the picture's own pixels (glows and outlines need room around it)
  const kx = own.w / p.box.w
  const padOwn = Math.ceil(pad * kx)
  const padWorld = padOwn / kx
  const animated = drawnFresh(compiled, view)
  const preview = previewFor(masked, compiled, view)
  const key = `${p.key}|${compiled.key}|${p.box.x},${p.box.y},${p.box.w},${p.box.h}|${p.mirrorX ? 1 : 0}${p.mirrorY ? 1 : 0}|${preview ? `${preview.mask}${preview.mode}` : ''}|${libVersion(lib)}`
  let entry = animated ? undefined : pictureCache.get(key)
  if (!entry) {
    const w = own.w + padOwn * 2
    const h = own.h + padOwn * 2
    const sctx = scratchCanvas(w, h)
    sctx.drawImage(p.img, p.src.x, p.src.y, p.src.w, p.src.h, padOwn, padOwn, own.w, own.h)
    const padded = { x: p.box.x - padWorld, y: p.box.y - padWorld, w: p.box.w + padWorld * 2, h: p.box.h + padWorld * 2 }
    // The source is the picture unflipped: texel u lands at the mirrored place when the picture is flipped.
    const uvToWorld: [number, number, number, number] = [
      p.mirrorX ? padded.x + padded.w : padded.x,
      p.mirrorY ? padded.y + padded.h : padded.y,
      p.mirrorX ? -padded.w : padded.w,
      p.mirrorY ? -padded.h : padded.h,
    ]
    const time = lookTime(view)
    const at = pictureSubject(p.box, own, p.mirrorX, p.mirrorY)
    const ok = gl.render(
      scratch!,
      w,
      h,
      { compiled, uvToWorld, snap: false, placement: { subject: at, frame: p.box, time, preview } },
      shaderPasses(compiled, uvToWorld, time, at)
    )
    if (!ok) return false
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    gl.drawTo(canvas.getContext('2d')!)
    entry = { canvas, pad: padWorld }
    if (!animated) remember(key, entry)
  }
  ctx.save()
  ctx.imageSmoothingEnabled = false
  if (p.opacity !== undefined && p.opacity < 1) ctx.globalAlpha *= Math.max(0, p.opacity)
  const dx = p.box.x - entry.pad
  const dy = p.box.y - entry.pad
  const dw = p.box.w + entry.pad * 2
  const dh = p.box.h + entry.pad * 2
  if (p.mirrorX || p.mirrorY) {
    ctx.translate(p.mirrorX ? dx * 2 + dw : 0, p.mirrorY ? dy * 2 + dh : 0)
    ctx.scale(p.mirrorX ? -1 : 1, p.mirrorY ? -1 : 1)
  }
  ctx.drawImage(entry.canvas, dx, dy, dw, dh)
  ctx.restore()
  return true
}

// ── tile layers ────────────────────────────────────────────────────────────────────────────────────

let tileCanvas: HTMLCanvasElement | null = null
const MAX_SIDE = 4096

/**
 * The last graded result of each tile layer: every redraw of the canvas (an edit anywhere, a selection, every frame of
 * a pan or zoom) graded every layer with a look again on the GPU. A grade covers a margin around what is visible and is
 * reused while it still covers the visible part at enough resolution and the layer's tiles and look are the same and
 * nothing in it moves with time (the view frame matters only to a vignette).
 */
const areaCache = new Map<string, { data: unknown; key: string; canvas: HTMLCanvasElement; area: Box; k: number }>()
let areaPixels = 0
const AREA_CACHE_PIXELS = 24_000_000

function rememberArea(id: string, data: unknown, key: string, source: LookGL, w: number, h: number, area: Box, k: number) {
  const old = areaCache.get(id)
  let canvas: HTMLCanvasElement
  if (old && old.canvas.width === w && old.canvas.height === h) {
    canvas = old.canvas
    areaCache.delete(id)
  } else {
    if (old) {
      areaPixels -= old.canvas.width * old.canvas.height
      areaCache.delete(id)
    }
    canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    areaPixels += w * h
  }
  const c = canvas.getContext('2d')
  if (!c) return
  c.globalCompositeOperation = 'copy'
  source.drawTo(c)
  areaCache.set(id, { data, key, canvas, area, k })
  while (areaPixels > AREA_CACHE_PIXELS && areaCache.size > 1) {
    const [k, e] = areaCache.entries().next().value!
    areaPixels -= e.canvas.width * e.canvas.height
    areaCache.delete(k)
  }
}

/** Canvas pixels per map pixel of a graded area: one (masks are evaluated per map pixel, like the game), less when it is very big. */
const areaScale = (a: Box): number => Math.min(1, MAX_SIDE / Math.max(a.w, a.h))

const covers = (outer: Box, inner: Box): boolean =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h

/**
 * The area to grade so that small pans and zooms reuse it: `area` grown by half its size on each side (whole tiles),
 * kept inside `bounds` (the layer's tiles) and never so big that its resolution drops below `res` canvas pixels per map
 * pixel (what the screen shows) or below what `area` alone would get.
 */
export function paddedArea(area: Box, bounds: Box | undefined, res: number): Box {
  const side = Math.max(area.w, area.h)
  const need = Math.min(res, areaScale(area))
  // the biggest side that still has `need` canvas pixels per map pixel
  const room = need > 0 ? MAX_SIDE / need : side
  const margin = Math.max(0, Math.min(side / 2, (room - side) / 2))
  const m = Math.floor(margin / 32) * 32
  if (m <= 0) return area
  let x0 = area.x - m
  let y0 = area.y - m
  let x1 = area.x + area.w + m
  let y1 = area.y + area.h + m
  if (bounds) {
    x0 = Math.max(x0, Math.min(area.x, bounds.x))
    y0 = Math.max(y0, Math.min(area.y, bounds.y))
    x1 = Math.min(x1, Math.max(area.x + area.w, bounds.x + bounds.w))
    y1 = Math.min(y1, Math.max(area.y + area.h, bounds.y + bounds.h))
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/**
 * The tiles of layers as they were painted, on the graphics card, while a look is dragged: every step grades them anew, but painting
 * and sending them each time was most of the work. Given back when the drag ends.
 */
const draggedTiles = new Map<string, { data: unknown; key: string; kept: KeptPicture; pixels: number }>()
const DRAGGED_PIXELS = 32_000_000

onLookDraft(() => {
  if (getLookDraft() || draggedTiles.size === 0) return
  const gl = lookGL()
  for (const { kept } of draggedTiles.values()) gl?.release(kept)
  draggedTiles.clear()
})

/** The tiles of `id` in `box`, kept or painted now (and kept if there is room). */
function tilesToGrade(gl: LookGL, id: string, from: AreaCacheKey | undefined, box: Box, w: number, h: number, paint: () => HTMLCanvasElement): KeptPicture | HTMLCanvasElement {
  if (!from || !getLookDraft()) return paint()
  const key = `${from.version}|${box.x},${box.y},${box.w},${box.h}|${w}x${h}`
  const hit = draggedTiles.get(id)
  if (hit && hit.key === key && hit.data === from.data) return hit.kept
  if (hit) {
    gl.release(hit.kept)
    draggedTiles.delete(id)
  }
  const painted = paint()
  let used = w * h
  for (const t of draggedTiles.values()) used += t.pixels
  if (used > DRAGGED_PIXELS) return painted
  const kept = gl.keep(painted)
  draggedTiles.set(id, { data: from.data, key, kept, pixels: w * h })
  return kept
}

/** What identifies a tile layer's graded result: the layer (subject), its tiles (by identity) and anything else that changes how it draws. */
export interface AreaCacheKey {
  data: unknown
  version: string
  /** The most worth grading: the box of the layer's tiles (map pixels). */
  bounds?: Box
  /** Canvas pixels per map pixel the screen shows (stage scale x pixel ratio): a reused grade must have at least this many. */
  res?: number
}

/**
 * Draws a tile layer with its look: `paint` draws the tiles of a box (map pixels) into an offscreen canvas covering it,
 * which is graded and drawn back. `area` is the visible part of the map; a cached grade (`cacheAs`) covers a margin
 * around it. False = nothing to grade.
 */
export function drawGradedArea(
  ctx: CanvasRenderingContext2D,
  area: Box,
  stack: LookLayer[],
  { id: subject, masked }: { id: string; masked: boolean },
  mapSize: { w: number; h: number },
  view: Box,
  paint: (c: CanvasRenderingContext2D, box: Box) => void,
  cacheAs?: AreaCacheKey
): boolean {
  const lv = getLookView()
  if (!lv.enabled || stack.length === 0 || area.w < 1 || area.h < 1) return false
  const gl = lookGL()
  if (!gl) return false
  const compiled = compileCached(stack, { subjectSize: mapSize, mapSize })
  if (compiled.neutral && compiled.shaders.length === 0) return false
  const moves = drawnFresh(compiled, lv)
  const preview = previewFor(masked, compiled, lv)
  // only a vignette is placed by the view frame; everything else is graded in map space
  const framed = compiled.vignette[0] !== 0
  const key = cacheAs && !moves
    ? `${compiled.key}|${framed ? `${view.x.toFixed(2)},${view.y.toFixed(2)},${view.w.toFixed(2)},${view.h.toFixed(2)}` : ''}|${preview ? `${preview.mask}${preview.mode}` : ''}|${libVersion(getLookLibrary().shaders)}|${cacheAs.version}`
    : null
  const res = Math.min(1, cacheAs?.res ?? 1)
  const hit = key ? areaCache.get(subject) : undefined
  if (hit && hit.key === key && hit.data === cacheAs!.data && covers(hit.area, area) && hit.k >= Math.min(res, areaScale(area)) - 1e-6) {
    ctx.save()
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(hit.canvas, hit.area.x, hit.area.y, hit.canvas.width / hit.k, hit.canvas.height / hit.k)
    ctx.restore()
    return true
  }
  // a grade kept for later covers a margin around the view, so the next frames of a pan or zoom reuse it (one that changes with the
  // next step of a drag is not)
  const dragged = getLookDraft() !== null
  const box = key && !dragged ? paddedArea(area, cacheAs!.bounds, res) : area
  const k = areaScale(box)
  const w = Math.max(1, Math.ceil(box.w * k))
  const h = Math.max(1, Math.ceil(box.h * k))
  const tiles = tilesToGrade(gl, subject, cacheAs, box, w, h, () => {
    tileCanvas ??= document.createElement('canvas')
    if (tileCanvas.width !== w) tileCanvas.width = w
    if (tileCanvas.height !== h) tileCanvas.height = h
    const tctx = tileCanvas.getContext('2d')!
    tctx.setTransform(1, 0, 0, 1, 0, 0)
    tctx.clearRect(0, 0, w, h)
    tctx.imageSmoothingEnabled = false
    tctx.setTransform(k, 0, 0, k, -box.x * k, -box.y * k)
    paint(tctx, box)
    return tileCanvas
  })
  const uvToWorld: [number, number, number, number] = [box.x, box.y, w / k, h / k]
  const time = lookTime(lv)
  const ok = gl.render(
    tiles,
    w,
    h,
    { compiled, uvToWorld, snap: true, placement: { subject: WORLD_SUBJECT, frame: view, time, preview } },
    shaderPasses(compiled, uvToWorld, time)
  )
  if (!ok) return false
  if (key && !dragged) rememberArea(subject, cacheAs!.data, key, gl, w, h, box, k)
  ctx.save()
  ctx.imageSmoothingEnabled = false
  gl.drawTo(ctx, box.x, box.y, w / k, h / k)
  ctx.restore()
  return true
}

/** Forgets every graded picture (the shader library changed). */
export function clearGradedPictures(): void {
  pictureCache.clear()
  cachedPixels = 0
  areaCache.clear()
  areaPixels = 0
}
