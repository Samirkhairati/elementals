// The marks of a climbable wall and a bridge on the map (shared/engine/traversal.ts): the wall's box with an arrow each way it is
// climbed and the tiles one gets off on, the bridge's four edges with a badge each that says what it is (and changes it).

import { SIDES, climbWays, type MapBox, type Side } from '../../../shared/engine/traversal'
import type { BridgeEdge, BridgeProps, ClimbWallProps } from '../../../shared/engine/types'
import { MOVEMENT_COLORS } from './tileMovementMarks'

export const EDGE_COLORS: Record<BridgeEdge, string> = { end: '#34d399', rail: '#f87171', drop: '#fb923c' }
const BLOCKED = '#f87171'
const DARK = 'rgba(0,0,0,.75)'

const OUT: Record<Side, [number, number]> = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] }

/** How big an edge's badge is and how far outside its edge it sits, in screen pixels. */
export const BADGE_RADIUS = 9
const BADGE_GAP = 20
/** Above the top edge is the node's name: its badge goes over that. */
const TOP_GAP = 32
/** A selected bridge's edges are drawn this far outside its box, clear of the selection frame and its handles. */
const EDGE_GAP = 4
/** Below this zoom an unselected bridge does not say its height. */
const LEVEL_SCALE = 0.5

/** The two ends of an edge. */
export function edgeLine(b: MapBox, side: Side): [number, number, number, number] {
  if (side === 'left') return [b.left, b.top, b.left, b.bottom]
  if (side === 'right') return [b.right, b.top, b.right, b.bottom]
  const y = side === 'top' ? b.top : b.bottom
  return [b.left, y, b.right, y]
}

/** Where the badge of an edge sits at a zoom. */
export function badgeAt(b: MapBox, side: Side, scale: number): { x: number; y: number } {
  const [x0, y0, x1, y1] = edgeLine(b, side)
  const [dx, dy] = OUT[side]
  const gap = (side === 'top' ? TOP_GAP : BADGE_GAP) / scale
  return { x: (x0 + x1) / 2 + dx * gap, y: (y0 + y1) / 2 + dy * gap }
}

/** What a click on an edge's badge makes of it. */
export const nextEdge = (edge: BridgeEdge): BridgeEdge => (edge === 'end' ? 'rail' : edge === 'rail' ? 'drop' : 'end')

/** The middles of the tiles one gets off on, as anchors, over the width of the wall. */
export function landings(b: MapBox, props: Pick<ClimbWallProps, 'way'>): { x: number; y: number }[] {
  const cols = Math.max(1, Math.round((b.right - b.left) / 32))
  const width = (b.right - b.left) / cols
  return climbWays(props).flatMap((way) => Array.from({ length: cols }, (_, i) => ({ x: b.left + (i + 0.5) * width, y: way === 'up' ? b.top : b.bottom + 32 })))
}

/** Dark under bright, so it reads on any art. */
function stroke(ctx: CanvasRenderingContext2D, colour: string, width: number) {
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = DARK
  ctx.lineWidth = width * 2.2
  ctx.stroke()
  ctx.strokeStyle = colour
  ctx.lineWidth = width
  ctx.stroke()
}

function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, length: number, head: number) {
  const [tx, ty] = [x + (dx * length) / 2, y + (dy * length) / 2]
  ctx.moveTo(x - (dx * length) / 2, y - (dy * length) / 2)
  ctx.lineTo(tx, ty)
  ctx.moveTo(tx - dx * head - dy * head, ty - dy * head - dx * head)
  ctx.lineTo(tx, ty)
  ctx.lineTo(tx - dx * head + dy * head, ty - dy * head + dx * head)
}

/** A climbable wall: its box, the way(s) up and down, and with `strong` (it is selected) where one gets off, red where one cannot. */
export function drawClimbWall(ctx: CanvasRenderingContext2D, b: MapBox, props: Pick<ClimbWallProps, 'way'>, scale: number, strong: boolean, blocked: (x: number, y: number) => boolean) {
  const px = 1 / scale
  ctx.save()
  ctx.globalAlpha = strong ? 1 : 0.75
  ctx.fillStyle = 'rgba(167,139,250,.14)'
  ctx.fillRect(b.left, b.top, b.right - b.left, b.bottom - b.top)
  if (!strong) {
    ctx.setLineDash([5 * px, 3 * px])
    ctx.strokeStyle = MOVEMENT_COLORS.climb
    ctx.lineWidth = 1.25 * px
    ctx.strokeRect(b.left, b.top, b.right - b.left, b.bottom - b.top)
    ctx.setLineDash([])
  }
  const ways = climbWays(props)
  const length = Math.min(b.bottom - b.top, 64) * 0.66
  ctx.beginPath()
  ways.forEach((way, i) => arrow(ctx, (b.left + b.right) / 2 + (ways.length === 1 ? 0 : i === 0 ? -6 : 6), (b.top + b.bottom) / 2, 0, way === 'up' ? -1 : 1, length, 4.5))
  stroke(ctx, MOVEMENT_COLORS.climb, 1.75)
  if (strong) {
    for (const at of landings(b, props)) {
      const no = blocked(at.x, at.y)
      ctx.strokeStyle = no ? BLOCKED : EDGE_COLORS.end
      ctx.fillStyle = no ? 'rgba(248,113,113,.22)' : 'rgba(52,211,153,.16)'
      ctx.lineWidth = 1.5 * px
      ctx.setLineDash([4 * px, 3 * px])
      ctx.fillRect(at.x - 14, at.y - 30, 28, 28)
      ctx.strokeRect(at.x - 14, at.y - 30, 28, 28)
      ctx.setLineDash([])
      if (!no) continue
      ctx.beginPath()
      ctx.moveTo(at.x - 5, at.y - 21)
      ctx.lineTo(at.x + 5, at.y - 11)
      ctx.moveTo(at.x + 5, at.y - 21)
      ctx.lineTo(at.x - 5, at.y - 11)
      stroke(ctx, BLOCKED, 1.75)
    }
  }
  ctx.restore()
}

/** A bridge's deck and edges: an End green, a Rail red, a Drop orange and dashed; with `strong` a badge on each edge. */
export function drawBridge(ctx: CanvasRenderingContext2D, b: MapBox, props: BridgeProps, scale: number, strong: boolean) {
  const px = 1 / scale
  ctx.save()
  ctx.globalAlpha = strong ? 1 : 0.7
  ctx.fillStyle = 'rgba(56,189,248,.1)'
  ctx.fillRect(b.left, b.top, b.right - b.left, b.bottom - b.top)
  const out = strong ? EDGE_GAP * px : 0
  const around = { left: b.left - out, right: b.right + out, top: b.top - out, bottom: b.bottom + out }
  for (const side of SIDES) {
    const [x0, y0, x1, y1] = edgeLine(around, side)
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.setLineDash(props[side] === 'drop' ? [7 * px, 6 * px] : [])
    stroke(ctx, EDGE_COLORS[props[side]], (strong ? 3 : 2) * px)
    ctx.setLineDash([])
  }
  if (strong) for (const side of SIDES) drawBadge(ctx, badgeAt(b, side, scale), side, props[side], px)
  if (strong || (props.level > 1 && scale >= LEVEL_SCALE)) {
    ctx.font = `600 ${11 * px}px ui-sans-serif, system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 3 * px
    ctx.lineJoin = 'round'
    ctx.strokeStyle = DARK
    const [x, y] = [(b.left + b.right) / 2, (b.top + b.bottom) / 2]
    ctx.strokeText(`Height ${props.level}`, x, y)
    ctx.fillStyle = '#e0f2fe'
    ctx.fillText(`Height ${props.level}`, x, y)
  }
  ctx.restore()
}

/** What an edge is, on a round badge: an arrow through it, a bar, or chevrons falling off it. */
function drawBadge(ctx: CanvasRenderingContext2D, at: { x: number; y: number }, side: Side, edge: BridgeEdge, px: number) {
  const [dx, dy] = OUT[side]
  ctx.beginPath()
  ctx.arc(at.x, at.y, BADGE_RADIUS * px, 0, Math.PI * 2)
  ctx.fillStyle = '#111827'
  ctx.fill()
  ctx.lineWidth = 1.5 * px
  ctx.strokeStyle = EDGE_COLORS[edge]
  ctx.stroke()
  ctx.beginPath()
  if (edge === 'end') {
    arrow(ctx, at.x, at.y, dx, dy, 9 * px, 3 * px)
  } else if (edge === 'rail') {
    ctx.moveTo(at.x - dy * 5 * px, at.y - dx * 5 * px)
    ctx.lineTo(at.x + dy * 5 * px, at.y + dx * 5 * px)
  } else {
    for (const off of [-2, 2.5]) {
      const [tx, ty] = [at.x + dx * (off + 1.5) * px, at.y + dy * (off + 1.5) * px]
      ctx.moveTo(tx - (dx * 3 + dy * 4) * px, ty - (dy * 3 + dx * 4) * px)
      ctx.lineTo(tx, ty)
      ctx.lineTo(tx - (dx * 3 - dy * 4) * px, ty - (dy * 3 - dx * 4) * px)
    }
  }
  ctx.lineWidth = (edge === 'rail' ? 2.5 : 1.75) * px
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke()
}
