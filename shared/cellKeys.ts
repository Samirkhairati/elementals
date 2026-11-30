// How a painted cell is keyed (docs/maps.md "Tiles in scenes", docs/scenes-and-maps-plan.md phase 2): a map file's layers by the
// map cell index (`row * width + col`), a scene's and every layer the editor holds by `"col,row"` offsets from the tile its
// `cellAnchor` stands on. `cellPos` / `cellKey` / `cellAt` read and write a cell by map column and row for both kinds, so
// code that works on cells need not care. Pure, no imports (sceneTree.ts and collisionLayers.ts use it).

const TILE = 32

/** An offset key (`"-1,2"`), not a map cell index. */
export const isOffsetCellKey = (key: string): boolean => /^-?\d+,-?\d+$/.test(key)

export const offsetCellKey = (dCol: number, dRow: number): string => `${dCol},${dRow}`

/** The tile an anchor stands on (the nearest one to an anchor off the grid): its feet are at the bottom-centre of it. */
export function anchorTile(anchor: { x: number; y: number }): { col: number; row: number } {
  return { col: Math.round((anchor.x - TILE / 2) / TILE) || 0, row: Math.round(anchor.y / TILE) - 1 }
}

/** Any layer-like node: one with a `cellAnchor` keys its cells as offsets (a Terrain or plugin layer never has one). */
export type CellHolder = object

/** The `cellAnchor` of a layer, if it has one. */
export function cellAnchorOf(layer: CellHolder): { x: number; y: number } | undefined {
  const anchor = (layer as { cellAnchor?: unknown }).cellAnchor as { x?: unknown; y?: unknown } | undefined
  return anchor && typeof anchor.x === 'number' && typeof anchor.y === 'number' ? (anchor as { x: number; y: number }) : undefined
}

/** The tile a layer's offset (0, 0) stands on; (0, 0) for map cells. */
export function cellOrigin(layer: CellHolder): { col: number; row: number } {
  const anchor = cellAnchorOf(layer)
  return anchor ? anchorTile(anchor) : { col: 0, row: 0 }
}

/** The map column and row of a stored key (a `"col,row"` offset, or a map cell index of a `width` tiles wide map); null for a broken key. */
export function cellPos(layer: CellHolder, key: string, width: number): { col: number; row: number } | null {
  if (isOffsetCellKey(key)) {
    const comma = key.indexOf(',')
    const origin = cellOrigin(layer)
    return { col: origin.col + Number(key.slice(0, comma)), row: origin.row + Number(key.slice(comma + 1)) }
  }
  const k = Number(key)
  if (!Number.isInteger(k) || k < 0 || width <= 0) return null
  return { col: k % width, row: Math.floor(k / width) }
}

/** The key the cell at the map column and row has in this layer; null when a map-cell layer cannot hold it (off its `width`). */
export function cellKey(layer: CellHolder, col: number, row: number, width: number): string | null {
  const anchor = cellAnchorOf(layer)
  if (anchor) {
    const origin = anchorTile(anchor)
    return offsetCellKey(col - origin.col, row - origin.row)
  }
  if (col < 0 || row < 0 || col >= width) return null
  return String(row * width + col)
}

/** The cell at the map column and row, if the layer has one there. */
export function cellAt<T>(layer: { data?: Record<number | string, T> }, col: number, row: number, width: number): T | undefined {
  const key = cellKey(layer, col, row, width)
  return key === null ? undefined : layer.data?.[key]
}
