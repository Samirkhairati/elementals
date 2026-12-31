// The marks that show a tile's Movement (shared/tileMovement.ts), the same on a tileset's picture (SVG) and on the map
// (canvas): a line along a slope with an arrow at its high end, two chevrons the way a ledge is hopped, a ladder for a climb.

import type { MoveDirection, TileMovement } from '../../../shared/tileMovement'

export interface MarkBox { x: number; y: number; w: number; h: number }
export type MarkLine = [number, number][]

export const MOVEMENT_COLORS: Record<TileMovement['kind'], string> = { slope: '#34d399', ledge: '#fb923c', climb: '#a78bfa' }

const WAY: Record<MoveDirection, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }

/** The lines of a mark in a tile's box. */
export function movementMark(m: TileMovement, box: MarkBox): MarkLine[] {
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  const s = Math.min(box.w, box.h)
  if (m.kind === 'slope') {
    // through the middle, as long as fits in the box
    const lean = m.rise / 32
    const half = Math.min(box.w * 0.44, (box.h * 0.44) / lean)
    const dir = m.up === 'right' ? 1 : -1
    const high: [number, number] = [cx + dir * half, cy - half * lean]
    const angle = Math.atan2(-lean, dir)
    const head = (side: number): [number, number] => [high[0] - Math.cos(angle + side) * s * 0.26, high[1] - Math.sin(angle + side) * s * 0.26]
    return [[[cx - dir * half, cy + half * lean], high], [head(0.55), high, head(-0.55)]]
  }
  if (m.kind === 'ledge') {
    const [dx, dy] = WAY[m.hop]
    const chevron = (at: number): MarkLine => {
      const tip: [number, number] = [cx + dx * s * at, cy + dy * s * at]
      const back = s * 0.2
      return [[tip[0] - dx * back - dy * back * 1.3, tip[1] - dy * back - dx * back * 1.3], tip, [tip[0] - dx * back + dy * back * 1.3, tip[1] - dy * back + dx * back * 1.3]]
    }
    return [chevron(0.02), chevron(0.28)]
  }
  const rail = s * 0.2
  const top = cy - s * 0.36
  const bottom = cy + s * 0.36
  return [[[cx - rail, top], [cx - rail, bottom]], [[cx + rail, top], [cx + rail, bottom]], ...[-0.22, 0, 0.22].map((at): MarkLine => [[cx - rail, cy + s * at], [cx + rail, cy + s * at]])]
}

/** Draws a mark on a canvas (dark under bright, so it reads on any art). */
export function drawMovementMark(ctx: CanvasRenderingContext2D, m: TileMovement, box: MarkBox, lineWidth: number): void {
  ctx.beginPath()
  for (const line of movementMark(m, box)) line.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(0,0,0,.75)'
  ctx.lineWidth = lineWidth * 2.2
  ctx.stroke()
  ctx.strokeStyle = MOVEMENT_COLORS[m.kind]
  ctx.lineWidth = lineWidth
  ctx.stroke()
}
