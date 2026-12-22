// How a painted cell is keyed (docs/maps.md "Tiles in scenes", docs/scenes-and-maps-plan.md phase 2): a map file's layers by the
// map cell index (`row * width + col`), a scene's and every layer the editor holds by `"col,row"` offsets from the tile its
// `cellAnchor` stands on. `cellPos` / `cellKey` / `cellAt` read and write a cell by map column and row for both kinds, so
// code that works on cells need not care. Pure, no imports (sceneTree.ts and collisionLayers.ts use it).
//
// A TileMap may have smaller cells than the map's 32 px tiles (`cellSize`: 16 or 8, docs/tilesets.md "Cell size"). Its columns
// and rows then count its own cells (two 16 px ones to a tile); the map's `width` stays in tiles everywhere, and the functions
// here do the conversion.

const TILE = 32

/** The cell sizes a TileMap may have, in pixels (whole parts of a 32 px tile). Absent on a layer = 32. */
export const CELL_SIZES = [32, 16, 8] as const
export type CellSize = (typeof CELL_SIZES)[number]
export const isCellSize = (v: unknown): v is CellSize => (CELL_SIZES as readonly unknown[]).includes(v)

/** The size of a layer's cells in pixels: 32 unless it is a TileMap with a `cellSize`. */
export function cellSizeOf(layer: CellHolder | null | undefined): CellSize {
  const size = (layer as { cellSize?: unknown } | null | undefined)?.cellSize
  return isCellSize(size) ? size : TILE
}
/** A cell size as a layer stores it (`cellSize`): 32 is the default and is left out. */
export const storedCellSize = (size: CellSize): CellSize | undefined => (size === TILE ? undefined : size)
/** The property of an exported tile layer that says its cell size (the same name as the node's field, so `cellSizeOf` reads its properties too). */
export const CELL_SIZE_PROPERTY = 'cellSize'
/** How many of a layer's cells go along one side of a map tile (1, 2 or 4). */
export const cellsPerTile = (layer: CellHolder | null | undefined): number => TILE / cellSizeOf(layer)

/** An offset key (`"-1,2"`), not a map cell index. */
export const isOffsetCellKey = (key: string): boolean => /^-?\d+,-?\d+$/.test(key)

export const offsetCellKey = (dCol: number, dRow: number): string => `${dCol},${dRow}`

/** The tile an anchor stands on (the nearest one to an anchor off the grid): its feet are at the bottom-centre of it. */
export function anchorTile(anchor: { x: number; y: number }): { col: number; row: number } {
  return { col: Math.round((anchor.x - TILE / 2) / TILE) || 0, row: Math.round(anchor.y / TILE) - 1 }
}

/** The cell of `size` px an anchor's tile starts with (its top-left one): where a layer's offset (0, 0) is. */
export function anchorCell(anchor: { x: number; y: number }, size: number): { col: number; row: number } {
  return { col: Math.round((anchor.x - TILE / 2) / size) || 0, row: Math.round((anchor.y - TILE) / size) || 0 }
}

/** Any layer-like node: one with a `cellAnchor` keys its cells as offsets (a Terrain or plugin layer never has one). */
export type CellHolder = object

/** The `cellAnchor` of a layer, if it has one. */
export function cellAnchorOf(layer: CellHolder): { x: number; y: number } | undefined {
  const anchor = (layer as { cellAnchor?: unknown }).cellAnchor as { x?: unknown; y?: unknown } | undefined
  return anchor && typeof anchor.x === 'number' && typeof anchor.y === 'number' ? (anchor as { x: number; y: number }) : undefined
}

/** The cell (of the layer's own size) its offset (0, 0) is; (0, 0) for map cells. */
export function cellOrigin(layer: CellHolder): { col: number; row: number } {
  const anchor = cellAnchorOf(layer)
  return anchor ? anchorCell(anchor, cellSizeOf(layer)) : { col: 0, row: 0 }
}

/** The column and row (in the layer's cells, from the map's corner) of a stored key (a `"col,row"` offset, or a cell index of a `width` tiles wide map); null for a broken key. */
export function cellPos(layer: CellHolder, key: string, width: number): { col: number; row: number } | null {
  if (isOffsetCellKey(key)) {
    const comma = key.indexOf(',')
    const origin = cellOrigin(layer)
    return { col: origin.col + Number(key.slice(0, comma)), row: origin.row + Number(key.slice(comma + 1)) }
  }
  const k = Number(key)
  if (!Number.isInteger(k) || k < 0 || width <= 0) return null
  const cols = width * cellsPerTile(layer)
  return { col: k % cols, row: Math.floor(k / cols) }
}

/** The key the cell at a column and row (in the layer's cells) has in this layer; null when a map-cell layer cannot hold it (off its `width` tiles). */
export function cellKey(layer: CellHolder, col: number, row: number, width: number): string | null {
  const anchor = cellAnchorOf(layer)
  if (anchor) {
    const origin = cellOrigin(layer)
    return offsetCellKey(col - origin.col, row - origin.row)
  }
  const cols = width * cellsPerTile(layer)
  if (col < 0 || row < 0 || col >= cols) return null
  return String(row * cols + col)
}

/** The cell at a column and row (in the layer's cells), if the layer has one there. */
export function cellAt<T>(layer: { data?: Record<number | string, T> }, col: number, row: number, width: number): T | undefined {
  const key = cellKey(layer, col, row, width)
  return key === null ? undefined : layer.data?.[key]
}
