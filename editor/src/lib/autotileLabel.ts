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
