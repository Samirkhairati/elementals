// Labelling autotiles in the editor (docs/autotiles.md "Using it"): where each part of a tile is, to draw the labels and to
// know which part a click hits. Labelling is by hand, like Tiled's terrain sets. Pure.

import { partsOfMode, type AutotileMode, type AutotilePart } from '../../../shared/autotile'

/** A part's square inside a tile of `size` pixels: a 3x3 grid of thirds (corners, sides, centre); `corners` sets use quarters. */
export function partRect(mode: AutotileMode, part: AutotilePart, size: number): { x: number; y: number; w: number; h: number } {
  if (mode === 'corners') {
    const h = size / 2
    const x = part === 'ne' || part === 'se' ? h : 0
    const y = part === 'sw' || part === 'se' ? h : 0
    return { x, y, w: h, h }
  }
  const t = size / 3
  const col = part === 'nw' || part === 'w' || part === 'sw' ? 0 : part === 'ne' || part === 'e' || part === 'se' ? 2 : 1
  const row = part === 'nw' || part === 'n' || part === 'ne' ? 0 : part === 'sw' || part === 's' || part === 'se' ? 2 : 1
  return { x: col * t, y: row * t, w: t, h: t }
}

const GRID: AutotilePart[][] = [
  ['nw', 'n', 'ne'],
  ['w', 'center', 'e'],
  ['sw', 's', 'se'],
]

/** The part of a tile under a point (pixels inside the tile), if the mode labels it there. */
export function partAt(mode: AutotileMode, px: number, py: number, size: number): AutotilePart | null {
  if (px < 0 || py < 0 || px >= size || py >= size) return null
  if (mode === 'corners') return py < size / 2 ? (px < size / 2 ? 'nw' : 'ne') : px < size / 2 ? 'sw' : 'se'
  const part = GRID[Math.min(2, Math.floor((py * 3) / size))][Math.min(2, Math.floor((px * 3) / size))]
  return partsOfMode(mode).includes(part) ? part : null
}

/**
 * The outline of a part as an SVG path (pixels inside a tile of `size`), drawn the way Godot draws peering bits: the middle a
 * square, the sides bars on the edges, the corners quarter discs in the tile's corners; a `corners` set's parts are its
 * quarters with the inner corner rounded. Hit testing stays `partAt` (the shapes sit inside its squares).
 */
export function partShape(mode: AutotileMode, part: AutotilePart, size: number): string {
  const { x, y, w } = partRect(mode, part, size)
  const n = (v: number) => Math.round(v * 100) / 100
  if (mode === 'corners') {
    // The top-left quarter with its inner corner (the one at the tile's middle) rounded, mirrored into place.
    const r = w * 0.45
    const right = part === 'ne' || part === 'se'
    const bottom = part === 'sw' || part === 'se'
    const fx = (v: number) => n(right ? size - v : v)
    const fy = (v: number) => n(bottom ? size - v : v)
    const sweep = right !== bottom ? 0 : 1
    return `M${fx(0)},${fy(0)} L${fx(w)},${fy(0)} L${fx(w)},${fy(w - r)} A${n(r)},${n(r)} 0 0 ${sweep} ${fx(w - r)},${fy(w)} L${fx(0)},${fy(w)} Z`
  }
  if (part === 'nw' || part === 'ne' || part === 'sw' || part === 'se') {
    // A quarter disc around the tile's corner.
    const cx = part === 'nw' || part === 'sw' ? 0 : size
    const cy = part === 'nw' || part === 'ne' ? 0 : size
    const ax = cx === 0 ? w : size - w
    const by = cy === 0 ? w : size - w
    const sweep = (cx === 0) === (cy === 0) ? 1 : 0
    return `M${n(cx)},${n(cy)} L${n(ax)},${n(cy)} A${n(w)},${n(w)} 0 0 ${sweep} ${n(cx)},${n(by)} Z`
  }
  return `M${n(x)},${n(y)} h${n(w)} v${n(w)} h${n(-w)} Z`
}
