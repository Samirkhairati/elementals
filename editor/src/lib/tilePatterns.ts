// Godot's TileMap patterns (docs/tilesets.md "Patterns"): saved arrangements of tiles, kept in the project's TileSet settings
// (`project/tileset-settings.json`) and painted as one stamp. Here: turning the brush into a pattern and back.

import type { CopiedTile, TileSelection } from '@/types/editor'
import { tileKey, type TilePattern, type TileRef } from '../../../shared/tileset'

const refOf = (t: CopiedTile): TileRef => ({ tilesetId: t.tilesetId, x: t.x, y: t.y, ...(t.alt ? { alt: t.alt } : {}) })

/** The brush as a pattern, cut to the cells that hold a tile; null when it holds none. */
export function selectionToPattern(sel: TileSelection, id: string, name: string): TilePattern | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  sel.tiles.forEach((t, i) => {
    if (!t || t.tilesetId === '__collision__') return
    const x = i % sel.width
    const y = Math.floor(i / sel.width)
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  })
  if (minX === Infinity) return null
  const cells: Record<string, TileRef> = {}
  sel.tiles.forEach((t, i) => {
    if (!t || t.tilesetId === '__collision__') return
    cells[tileKey(i % sel.width - minX, Math.floor(i / sel.width) - minY)] = refOf(t)
  })
  return { id, name, size: { w: maxX - minX + 1, h: maxY - minY + 1 }, cells }
}

/** A pattern as the brush (cells it leaves empty stay empty: painting it keeps what is under them). */
export function patternToSelection(pattern: TilePattern): TileSelection {
  const { w, h } = pattern.size
  const tiles: (CopiedTile | null)[] = []
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ref = pattern.cells[tileKey(x, y)]
      tiles.push(ref ? { tilesetId: ref.tilesetId, x: ref.x, y: ref.y, ...(ref.alt ? { alt: ref.alt } : {}) } : null)
    }
  }
  return { width: w, height: h, tiles, sparse: true }
}

/** How many tiles a pattern paints. */
export const patternTileCount = (pattern: TilePattern): number => Object.keys(pattern.cells).length

/** A fresh pattern id. */
export const newPatternId = (taken: readonly TilePattern[]): string => {
  let n = taken.length + 1
  while (taken.some((p) => p.id === `pattern-${n}`)) n++
  return `pattern-${n}`
}
