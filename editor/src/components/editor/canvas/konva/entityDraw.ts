// Canvas 2D drawing helpers for entity visuals. Plain functions over a CanvasRenderingContext2D so the
// entity nodes, the placement ghost and the overlays all draw the same way. Everything that must stay a
// fixed size on screen takes `scale` (the stage zoom) and divides by it; nothing here allocates per call
// except short-lived strings, so panning with many entities stays smooth.

import { ICON_PATHS } from '@/lib/iconPaths'
import type { Rect } from '@/lib/entityVisuals'
import type { CameraProps, Facing, SightProps } from '../../../../../../shared/engine/types'
import { sightEye, sightPolygons } from '../../../../../../shared/engine/sight'
import { cameraLimits, cameraLook, cameraView, clampRect } from '../../../../../../shared/engine/camera'

export const TRIGGER_RGB = '45,212,191'
export const EVENT_RGB = '96,165,250'
export const LIGHT_RGB = '252,211,77'
/** The marks of a Sound and a Sound Zone, and how far a selected Sound is heard. */
export const SOUND_RGB = '244,114,182'
export const MOVE_RGB = '52,211,153'

const pathCache = new Map<string, Path2D[]>()

function iconPaths(name: string): Path2D[] | null {
  if (typeof Path2D === 'undefined') return null
  let paths = pathCache.get(name)
  if (!paths) {
    const defs = ICON_PATHS[name]
    if (!defs) return null
    paths = defs.map((d) => new Path2D(d))
    pathCache.set(name, paths)
  }
  return paths
}

/** Draws a lucide icon (24x24 stroke icon) with its top-left at (x, y), `size` px wide. */
export function drawIcon(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, size: number, color: string, lineWidth = 2) {
  const paths = iconPaths(name)
  if (!paths) return
  const k = size / 24
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(k, k)
  ctx.strokeStyle = color
  ctx.lineWidth = lineWidth
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const p of paths) ctx.stroke(p)
  ctx.restore()
}

export function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.lineTo(x + w - rr, y)
  ctx.arcTo(x + w, y, x + w, y + rr, rr)
  ctx.lineTo(x + w, y + h - rr)
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr)
  ctx.lineTo(x + rr, y + h)
  ctx.arcTo(x, y + h, x, y + h - rr, rr)
  ctx.lineTo(x, y + rr)
  ctx.arcTo(x, y, x + rr, y, rr)
  ctx.closePath()
}

/**
 * A node's area (the box of its StaticBody / Area CollisionShape): a solid border in the overlay tint over an almost
 * transparent fill of the same tint. `strong` is the selected entity's. Lines keep their width on screen at any zoom,
 * like the shape editor's outlines of StaticBody and Area shapes.
 */
export function drawFootprint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rgb: string,
  scale: number,
  strong: boolean,
  /** A polygon collider instead of the box: points relative to (ax, ay). */
  poly?: { points: readonly { x: number; y: number }[]; closed: boolean; ax: number; ay: number } | null
) {
  ctx.beginPath()
  if (poly) {
    poly.points.forEach((p, i) => (i === 0 ? ctx.moveTo(poly.ax + p.x, poly.ay + p.y) : ctx.lineTo(poly.ax + p.x, poly.ay + p.y)))
    if (poly.closed) ctx.closePath()
  } else {
    ctx.rect(x, y, w, h)
  }
  ctx.fillStyle = `rgba(${rgb},${strong ? 0.5 : 0.38})`
  if (!poly || poly.closed) ctx.fill()
  if (poly && !poly.closed) {
    // A line collider: a wider band so it reads at any zoom.
    ctx.lineWidth = (strong ? 4 : 3) / scale
    ctx.strokeStyle = `rgba(${rgb},0.5)`
    ctx.stroke()
  }
  ctx.lineWidth = (strong ? 1.5 : 1) / scale
  ctx.strokeStyle = `rgba(${rgb},1)`
  ctx.stroke()
}

/** What an anchor handle shows inside its ring: a cross (a position to grab), or four arrows (moves a whole body). */
export type AnchorGlyph = 'cross' | 'move'

export interface AnchorStyle {
  /** The ring colour: amber for Nodes, red for a StaticBody, light blue for an Area, yellow for a sprite. */
  color?: string
  /** Selected or grabbable: the full handle. Off: the small marker every other node shows. */
  strong?: boolean
  glyph?: AnchorGlyph
}

/** Ring colours of the anchor handles, one per kind of thing they move. */
export const ANCHOR_COLORS = { node: '#fbbf24', body: '#f87171', area: '#38bdf8', scatter: '#a3e635', sprite: '#facc15' } as const

/** Radius of the full anchor handle in screen pixels (handles grab a little beyond it). */
export const ANCHOR_RADIUS = 7

/**
 * Every anchor on the canvas, one design (constant size on screen, readable on any background): a dark disc with a
 * coloured ring and a cross whose arms reach past the ring, or four arrows for the move handle of a StaticBody / Area.
 * Nodes that are not selected get the small version: a ring and short arms.
 */
export function drawAnchor(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, style: AnchorStyle = {}) {
  const { color = ANCHOR_COLORS.node, strong = true, glyph = 'cross' } = style
  const r = (strong ? ANCHOR_RADIUS : 3.5) / scale
  const arm = r + (strong ? 4 : 3) / scale
  ctx.save()
  // the disc (a dark halo keeps it readable on light art)
  ctx.beginPath()
  ctx.arc(x, y, r + 1 / scale, 0, Math.PI * 2)
  ctx.fillStyle = strong ? 'rgba(12,12,16,0.82)' : 'rgba(0,0,0,0.45)'
  ctx.fill()
  if (glyph === 'cross') {
    ctx.beginPath()
    ctx.moveTo(x - arm, y)
    ctx.lineTo(x + arm, y)
    ctx.moveTo(x, y - arm)
    ctx.lineTo(x, y + arm)
    ctx.lineCap = 'round'
    ctx.lineWidth = (strong ? 3.5 : 3) / scale
    ctx.strokeStyle = 'rgba(0,0,0,0.75)'
    ctx.stroke()
    ctx.lineWidth = (strong ? 1.5 : 1.25) / scale
    ctx.strokeStyle = strong ? color : 'rgba(255,255,255,0.85)'
    ctx.stroke()
  } else {
    const a = r * 0.62
    const h = r * 0.26
    ctx.beginPath()
    ctx.moveTo(x - a, y)
    ctx.lineTo(x + a, y)
    ctx.moveTo(x, y - a)
    ctx.lineTo(x, y + a)
    for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const tx = x + ux * a
      const ty = y + uy * a
      ctx.moveTo(tx - ux * h + uy * h, ty - uy * h + ux * h)
      ctx.lineTo(tx, ty)
      ctx.lineTo(tx - ux * h - uy * h, ty - uy * h - ux * h)
    }
    ctx.lineWidth = 1.25 / scale
    ctx.strokeStyle = '#fff'
    ctx.stroke()
  }
  // the ring
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.lineWidth = (strong ? 2 : 1.25) / scale
  ctx.strokeStyle = strong ? color : 'rgba(255,255,255,0.85)'
  ctx.stroke()
  if (glyph === 'cross' && strong) {
    ctx.beginPath()
    ctx.arc(x, y, 1.5 / scale, 0, Math.PI * 2)
    ctx.fillStyle = '#fff'
    ctx.fill()
  }
  ctx.restore()
}

/** A node's anchor (its position, what it turns around): the full handle for the selected node, the small one for others. */
export function drawAnchorCross(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, strong = true) {
  drawAnchor(ctx, x, y, scale, { strong })
}

/** Name pill centred on `cx`, sitting above `top` (all in map space, constant size on screen). */
export function drawLabel(ctx: CanvasRenderingContext2D, text: string, cx: number, top: number, scale: number, emphasis: 'selected' | 'hover' | 'plain') {
  const fs = 11 / scale
  ctx.font = `${fs}px "JetBrains Mono", ui-monospace, monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const padX = 6 / scale
  const h = 16 / scale
  const w = ctx.measureText(text).width + padX * 2
  const x = cx - w / 2
  const y = top - h - 4 / scale
  roundRectPath(ctx, x, y, w, h, 3 / scale)
  ctx.fillStyle = emphasis === 'plain' ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.88)'
  ctx.fill()
  ctx.lineWidth = 1 / scale
  ctx.strokeStyle = emphasis === 'selected' ? 'rgba(255,255,255,0.95)' : emphasis === 'hover' ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.18)'
  ctx.stroke()
  ctx.fillStyle = emphasis === 'plain' ? 'rgba(255,255,255,0.75)' : '#ffffff'
  ctx.fillText(text, cx, y + h / 2 + 0.5 / scale)
}

/** Small round-rect badge with an icon, top-left at (x, y), 16 screen px. */
export function drawBadge(ctx: CanvasRenderingContext2D, icon: string, x: number, y: number, scale: number, rgb: string) {
  const s = 16 / scale
  roundRectPath(ctx, x, y, s, s, 4 / scale)
  ctx.fillStyle = 'rgba(10,14,24,0.92)'
  ctx.fill()
  ctx.lineWidth = 1 / scale
  ctx.strokeStyle = `rgba(${rgb},0.95)`
  ctx.stroke()
  drawIcon(ctx, icon, x + 3 / scale, y + 3 / scale, 10 / scale, `rgba(${rgb},1)`, 2.4)
}

/** Selection frame: thin white outline with L-shaped corner ticks. */
export function drawSelectionFrame(ctx: CanvasRenderingContext2D, r: Rect, scale: number) {
  ctx.lineWidth = 1 / scale
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'
  ctx.setLineDash([3 / scale, 3 / scale])
  ctx.strokeRect(r.x, r.y, r.w, r.h)
  ctx.setLineDash([])
  const t = Math.min(6 / scale, r.w / 3, r.h / 3)
  ctx.lineWidth = 2 / scale
  ctx.strokeStyle = '#ffffff'
  ctx.beginPath()
  const { x, y, w, h } = r
  ctx.moveTo(x, y + t)
  ctx.lineTo(x, y)
  ctx.lineTo(x + t, y)
  ctx.moveTo(x + w - t, y)
  ctx.lineTo(x + w, y)
  ctx.lineTo(x + w, y + t)
  ctx.moveTo(x + w, y + h - t)
  ctx.lineTo(x + w, y + h)
  ctx.lineTo(x + w - t, y + h)
  ctx.moveTo(x + t, y + h)
  ctx.lineTo(x, y + h)
  ctx.lineTo(x, y + h - t)
  ctx.stroke()
}

export function drawHoverFrame(ctx: CanvasRenderingContext2D, r: Rect, scale: number) {
  roundRectPath(ctx, r.x, r.y, r.w, r.h, 3 / scale)
  ctx.fillStyle = 'rgba(255,255,255,0.08)'
  ctx.fill()
  ctx.lineWidth = 1 / scale
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'
  ctx.stroke()
}

/** Dashed ring showing the roaming area of a wandering entity (radius in tiles around its tile centre). */
export function drawWanderRing(ctx: CanvasRenderingContext2D, anchorX: number, anchorY: number, radiusTiles: number, scale: number) {
  const r = radiusTiles * 32 + 16
  ctx.beginPath()
  ctx.arc(anchorX, anchorY - 16, r, 0, Math.PI * 2)
  ctx.fillStyle = `rgba(${MOVE_RGB},0.07)`
  ctx.fill()
  ctx.lineWidth = 1.5 / scale
  ctx.strokeStyle = `rgba(${MOVE_RGB},0.85)`
  ctx.setLineDash([6 / scale, 4 / scale])
  ctx.stroke()
  ctx.setLineDash([])
}

/**
 * A Patrol path while its entity is selected: a line through the centres of its tiles (offsets from the start tile,
 * the start included), closed for a loop, with a dot per point.
 */
export function drawPatrolPath(ctx: CanvasRenderingContext2D, anchorX: number, anchorY: number, path: readonly { x: number; y: number }[], loop: boolean, scale: number) {
  if (path.length === 0) return
  const pts = [{ x: 0, y: 0 }, ...path].map((p) => ({ x: anchorX + p.x * 32, y: anchorY - 16 + p.y * 32 }))
  ctx.beginPath()
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
  if (loop && pts.length > 2) ctx.closePath()
  ctx.lineWidth = 2 / scale
  ctx.strokeStyle = `rgba(${MOVE_RGB},0.9)`
  ctx.setLineDash([6 / scale, 4 / scale])
  ctx.stroke()
  ctx.setLineDash([])
  pts.forEach((p, i) => {
    ctx.beginPath()
    ctx.arc(p.x, p.y, (i === 0 ? 3 : 4.5) / scale, 0, Math.PI * 2)
    ctx.fillStyle = i === 0 ? '#ffffff' : `rgba(${MOVE_RGB},1)`
    ctx.fill()
  })
}

/**
 * What a Sight sees while its entity is selected: one polygon per direction (the shared geometry the game uses, in map
 * pixels; walls and bodies are not checked here) and the eye as a small dot.
 */
export function drawSightRange(ctx: CanvasRenderingContext2D, sight: SightProps, anchorX: number, anchorY: number, facing: Facing, scale: number) {
  ctx.fillStyle = 'rgba(250,204,21,0.14)'
  ctx.strokeStyle = 'rgba(250,204,21,0.8)'
  ctx.lineWidth = 1 / scale
  for (const poly of sightPolygons(sight, anchorX, anchorY, facing)) {
    ctx.beginPath()
    poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
  const eye = sightEye(sight, anchorX, anchorY)
  ctx.beginPath()
  ctx.arc(eye.x, eye.y, 3 / scale, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(250,204,21,1)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(15,23,42,0.9)'
  ctx.stroke()
}

/**
 * What a Camera shows in the game (docs/engine-design.md "Camera"): the view rectangle around where it looks (the game's
 * view divided by its zoom, kept inside its limits as the game keeps it), its box of tiles when it has one, and a cross
 * where it looks.
 */
export function drawCameraView(ctx: CanvasRenderingContext2D, camera: CameraProps, anchorX: number, anchorY: number, map: { width: number; height: number }, view: { width: number; height: number }, scale: number) {
  const look = cameraLook({ x: anchorX, y: anchorY }, camera)
  const limits = cameraLimits(camera, map)
  const rect = clampRect(cameraView(look, view, camera.zoom), limits)
  ctx.lineWidth = 1.5 / scale
  if (camera.limit === 'box') {
    ctx.setLineDash([6 / scale, 4 / scale])
    ctx.strokeStyle = 'rgba(56,189,248,0.7)'
    ctx.strokeRect(limits.x, limits.y, limits.width, limits.height)
    ctx.setLineDash([])
  }
  ctx.fillStyle = 'rgba(56,189,248,0.06)'
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height)
  ctx.strokeStyle = camera.current ? 'rgba(56,189,248,0.95)' : 'rgba(56,189,248,0.5)'
  ctx.strokeRect(rect.x, rect.y, rect.width, rect.height)
  const r = 6 / scale
  ctx.beginPath()
  ctx.moveTo(look.x - r, look.y)
  ctx.lineTo(look.x + r, look.y)
  ctx.moveTo(look.x, look.y - r)
  ctx.lineTo(look.x, look.y + r)
  ctx.stroke()
}

/** Resize handle square (8 screen px) centred on (x, y). */
export function drawHandle(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number) {
  const s = 8 / scale
  ctx.beginPath()
  ctx.rect(x - s / 2, y - s / 2, s, s)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.lineWidth = 1.5 / scale
  ctx.strokeStyle = 'rgba(15,23,42,0.9)'
  ctx.stroke()
}

/** Size read-out next to a rect while dragging, e.g. "32x32  offset 0,0". */
export function drawReadout(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, scale: number) {
  const fs = 11 / scale
  ctx.font = `${fs}px "JetBrains Mono", ui-monospace, monospace`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const padX = 6 / scale
  const h = 18 / scale
  const w = ctx.measureText(text).width + padX * 2
  roundRectPath(ctx, x, y, w, h, 3 / scale)
  ctx.fillStyle = 'rgba(0,0,0,0.88)'
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.fillText(text, x + padX, y + h / 2 + 0.5 / scale)
}
