import type { CopiedTile, PaintMode, Pos, TileSelection } from '@/types/editor'
import type { CellLayerNode } from '../../../shared/sceneTree'
import { cellKey, cellSizeOf, cellsPerTile, storedCellSize } from '../../../shared/cellKeys'
import type { CellsLayer } from '../../../shared/sceneCells'
import { usedTileRect } from './canvasExtent'
import { tileProbability } from './tileDraw'
import { bitsOfMode, paintAutotile, tileAt, usesCenter, type AutotileSet } from '../../../shared/autotile'

/**
 * Pure tile-painting operations. They take plain layer data and return a *new*
 * data object, or `null` when the operation would not change anything.
 * Nothing here touches React, IPC or global state (other than `Math.random` and reading the tiles' probability,
 * lib/tileDraw.ts).
 */

export type TileMap = NonNullable<CellLayerNode['data']>

/**
 * Where a layer's cells are: the map's size and the layer's `cellAnchor` when it keys its cells as offsets
 * (shared/sceneCells.ts; every TileMap and StaticBody of an open map does), else map cell indexes. Offset cells have no edge (the
 * infinite canvas, docs/scenes-and-maps-plan.md phase 3): brushes paint anywhere, and fills stay inside `fillArea` (the map's
 * bounds and the cells painted already, so a fill of empty space ends). Map cells stay on the map.
 * `width` x `height` are the map's tiles; the cells themselves (what a brush, a fill or a terrain counts) are the layer's own,
 * smaller than a tile on a TileMap with a `cellSize`.
 */
export interface GridSize {
  width: number
  height: number
  cellAnchor?: { x: number; y: number }
  /** The layer's cells in pixels (absent = 32, one per tile). */
  cellSize?: number
  /** Where a fill may spread (cells, inclusive); the map when absent. */
  fillArea?: { col0: number; row0: number; col1: number; row1: number }
}

/** The grid of a layer on a map of `size`. */
export function layerGrid(size: { width: number; height: number }, layer: object | undefined): GridSize {
  const anchor = layer && 'cellAnchor' in layer ? (layer.cellAnchor as GridSize['cellAnchor']) : undefined
  const cellSize = storedCellSize(cellSizeOf(layer))
  if (!anchor) return { width: size.width, height: size.height, cellSize }
  const used = usedTileRect(layer as CellsLayer, size.width, size.height)
  const per = cellsPerTile(layer)
  const fillArea = {
    col0: Math.min(0, used?.col0 ?? 0),
    row0: Math.min(0, used?.row0 ?? 0),
    col1: Math.max(size.width * per - 1, used?.col1 ?? 0),
    row1: Math.max(size.height * per - 1, used?.row1 ?? 0),
  }
  return { width: size.width, height: size.height, cellAnchor: anchor, cellSize, fillArea }
}

const onMap = (size: GridSize, x: number, y: number) => x >= 0 && x < size.width * cellsPerTile(size) && y >= 0 && y < size.height * cellsPerTile(size)
/** Where a brush, the eraser or a rectangle may put a cell: anywhere for offset cells, on the map for map cells. */
const inBounds = (size: GridSize, x: number, y: number) => !!size.cellAnchor || onMap(size, x, y)
/** Where a fill may spread. */
function inFill(size: GridSize, x: number, y: number): boolean {
  const a = size.fillArea
  if (!size.cellAnchor || !a) return onMap(size, x, y)
  return x >= a.col0 && x <= a.col1 && y >= a.row0 && y <= a.row1
}

/** The key of the cell (x, y) of the layer (inside it: callers check `inBounds`). */
const cellIndex = (size: GridSize, x: number, y: number): string => cellKey(size, x, y, size.width) ?? ''

/** Pick the tile of `selection` that tiles (modulo) onto (x, y) when the pattern is anchored at `anchor`. */
export function anchoredTile(selection: TileSelection, x: number, y: number, anchor: Pos): CopiedTile | null {
  const offsetX = (x - anchor.x) % selection.width
  const offsetY = (y - anchor.y) % selection.height
  const srcX = offsetX >= 0 ? offsetX : selection.width + offsetX
  const srcY = offsetY >= 0 ? offsetY : selection.height + offsetY
  return selection.tiles[srcY * selection.width + srcX] ?? null
}

/**
 * A random tile of a list, each as likely as its probability (Godot's TileData probability; 1 when it has none). Tiles of
 * probability 0 are picked only when nothing else can be.
 */
export function weightedPick<T extends CopiedTile | null>(tiles: readonly T[], random: () => number = Math.random, weightOf: (t: CopiedTile) => number = tileProbability): T | undefined {
  if (tiles.length === 0) return undefined
  const weights = tiles.map((t) => (t ? Math.max(0, weightOf(t)) : 1))
  const total = weights.reduce((a, b) => a + b, 0)
  if (total <= 0) return tiles[Math.floor(random() * tiles.length)]
  let r = random() * total
  for (let i = 0; i < tiles.length; i++) {
    r -= weights[i]
    if (r < 0) return tiles[i]
  }
  return tiles[tiles.length - 1]
}

/** A random tile of the selection by probability (may be null for empty stamp cells). */
export function randomTile(selection: TileSelection): CopiedTile | null {
  return weightedPick(selection.tiles) ?? null
}

/**
 * Shared source-tile resolution.
 *  - `random`: random tile of the selection.
 *  - otherwise (continuous / discontinuous): the pattern tiled from `anchor`.
 * Callers that need a different fallback (e.g. brush discontinuous = stamp-relative) handle that case themselves.
 */
export function resolveSourceTile(
  selection: TileSelection,
  mode: PaintMode,
  x: number,
  y: number,
  anchor: Pos
): CopiedTile | null {
  if (mode === 'random') return randomTile(selection)
  return anchoredTile(selection, x, y, anchor)
}

/** Mutable working copy that remembers whether any cell really changed. */
class Draft {
  readonly data: TileMap
  changed = false

  /** `sparse`: an empty cell of the brush (a pattern's hole) keeps what is under it instead of erasing it. */
  constructor(source: TileMap | undefined, private readonly sparse = false) {
    this.data = { ...(source || {}) }
  }

  set(index: string, tile: CopiedTile | null) {
    const existing = this.data[index]
    if (tile === null) {
      if (this.sparse) return
      if (existing !== undefined) {
        delete this.data[index]
        this.changed = true
      }
      return
    }
    if (!existing || existing.tilesetId !== tile.tilesetId || existing.x !== tile.x || existing.y !== tile.y || (existing.alt ?? 0) !== (tile.alt ?? 0)) {
      this.data[index] = tile.alt ? { tilesetId: tile.tilesetId, x: tile.x, y: tile.y, alt: tile.alt } : { tilesetId: tile.tilesetId, x: tile.x, y: tile.y }
      this.changed = true
    }
  }

  result(): TileMap | null {
    return this.changed ? this.data : null
  }
}

/**
 * Stamp the selection with its top-left corner at (gridX, gridY).
 * `anchor` is the stroke start (only used by `continuous` mode; without it continuous behaves like discontinuous).
 */
export function brushPaint(
  data: TileMap | undefined,
  size: GridSize,
  gridX: number,
  gridY: number,
  selection: TileSelection,
  mode: PaintMode,
  anchor: Pos | null
): TileMap | null {
  const draft = new Draft(data, selection.sparse)
  for (let dy = 0; dy < selection.height; dy++) {
    for (let dx = 0; dx < selection.width; dx++) {
      const targetX = gridX + dx
      const targetY = gridY + dy
      if (!inBounds(size, targetX, targetY)) continue

      let tile: CopiedTile | null
      if (mode === 'continuous' && anchor) {
        tile = anchoredTile(selection, targetX, targetY, anchor)
      } else if (mode === 'random') {
        tile = randomTile(selection)
      } else {
        tile = selection.tiles[dy * selection.width + dx] ?? null
      }
      draft.set(cellIndex(size, targetX, targetY), tile)
    }
  }
  return draft.result()
}

/** The cells on the straight line from one cell to another (Bresenham), both ends included: a fast stroke leaves no gaps. */
export function cellsOnLine(x0: number, y0: number, x1: number, y1: number): Pos[] {
  const out: Pos[] = []
  const dx = Math.abs(x1 - x0)
  const dy = -Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1
  const sy = y0 < y1 ? 1 : -1
  let err = dx + dy
  let x = x0
  let y = y0
  for (let guard = 0; guard < 4096; guard++) {
    out.push({ x, y })
    if (x === x1 && y === y1) break
    const e2 = 2 * err
    if (e2 >= dy) {
      err += dy
      x += sx
    }
    if (e2 <= dx) {
      err += dx
      y += sy
    }
  }
  return out
}

/**
 * Godot's Line tool: the selection along the straight line from `start` to `end`, tiled from `start` (random picks per cell).
 */
export function lineFill(
  data: TileMap | undefined,
  size: GridSize,
  start: Pos,
  end: Pos,
  selection: TileSelection,
  mode: PaintMode
): TileMap | null {
  const draft = new Draft(data, selection.sparse)
  for (const { x, y } of cellsOnLine(start.x, start.y, end.x, end.y)) {
    if (inBounds(size, x, y)) draft.set(cellIndex(size, x, y), resolveSourceTile(selection, mode, x, y, start))
  }
  return draft.result()
}

/** Erase the single cell at (gridX, gridY). Returns null if it is already empty or out of bounds. */
export function erase(data: TileMap | undefined, size: GridSize, gridX: number, gridY: number): TileMap | null {
  if (!inBounds(size, gridX, gridY)) return null
  const index = cellIndex(size, gridX, gridY)
  if (!data || !data[index]) return null
  const next = { ...data }
  delete next[index]
  return next
}

const tileKey = (t: CopiedTile | undefined) => (t ? `${t.tilesetId}_${t.x}_${t.y}` : 'empty')

/**
 * 4-connected flood fill starting at (gridX, gridY) over cells that currently hold the same tile (or are all empty).
 * `anchor` is the stroke start; falls back to the click position when absent.
 */
export function bucketFill(
  data: TileMap | undefined,
  size: GridSize,
  gridX: number,
  gridY: number,
  selection: TileSelection,
  mode: PaintMode,
  anchor: Pos | null
): TileMap | null {
  if (!inFill(size, gridX, gridY)) return null
  const source = data || {}
  const draft = new Draft(data, selection.sparse)
  const targetKey = tileKey(source[cellIndex(size, gridX, gridY)])

  const queue: Pos[] = [{ x: gridX, y: gridY }]
  const visited = new Set<string>()
  const fallbackAnchor: Pos = anchor ?? { x: gridX, y: gridY }

  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head]
    const idx = cellIndex(size, x, y)
    if (visited.has(idx)) continue
    visited.add(idx)

    draft.set(idx, resolveSourceTile(selection, mode, x, y, fallbackAnchor))

    const neighbours: Pos[] = [
      { x, y: y - 1 },
      { x, y: y + 1 },
      { x: x - 1, y },
      { x: x + 1, y },
    ]
    for (const n of neighbours) {
      if (!inFill(size, n.x, n.y)) continue
      const nIdx = cellIndex(size, n.x, n.y)
      if (!visited.has(nIdx) && tileKey(source[nIdx]) === targetKey) queue.push(n)
    }
  }
  return draft.result()
}

/**
 * Fill the (clamped) rectangle spanned by two corners (in any order) with the selection tiled from `start`.
 * `continuous` and `discontinuous` behave identically here; `random` picks per cell.
 */
export function rectangleFill(
  data: TileMap | undefined,
  size: GridSize,
  start: Pos,
  end: Pos,
  selection: TileSelection,
  mode: PaintMode
): TileMap | null {
  const draft = new Draft(data, selection.sparse)
  for (const { x, y } of rectCells(size, start, end)) draft.set(cellIndex(size, x, y), resolveSourceTile(selection, mode, x, y, start))
  return draft.result()
}

/** The cells of the rectangle spanned by two corners (in any order), row by row: clamped to the map for map cells. */
export function rectCells(size: GridSize, start: Pos, end: Pos): Pos[] {
  // offset cells have no edge; map cells are clamped to the map
  const free = !!size.cellAnchor
  const minX = free ? Math.min(start.x, end.x) : Math.max(0, Math.min(start.x, end.x))
  const minY = free ? Math.min(start.y, end.y) : Math.max(0, Math.min(start.y, end.y))
  const maxX = free ? Math.max(start.x, end.x) : Math.min(size.width * cellsPerTile(size) - 1, Math.max(start.x, end.x))
  const maxY = free ? Math.max(start.y, end.y) : Math.min(size.height * cellsPerTile(size) - 1, Math.max(start.y, end.y))
  const out: Pos[] = []
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) out.push({ x, y })
  return out
}

/**
 * The cells (map columns and rows) of the 4-connected region around (gridX, gridY) that holds the same tile as that cell.
 * Lets a multi-layer bucket fill decide the region on one layer and apply it to all of them.
 */
export function floodRegion(
  data: TileMap | undefined,
  size: GridSize,
  gridX: number,
  gridY: number,
  keyOf: (tile: CopiedTile | undefined) => string = tileKey
): Pos[] | null {
  if (!inFill(size, gridX, gridY)) return null
  const source = data || {}
  const targetKey = keyOf(source[cellIndex(size, gridX, gridY)])
  const queue: Pos[] = [{ x: gridX, y: gridY }]
  const visited = new Set<string>()
  const region: Pos[] = []

  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head]
    const idx = cellIndex(size, x, y)
    if (visited.has(idx)) continue
    visited.add(idx)
    region.push({ x, y })
    for (const n of [{ x, y: y - 1 }, { x, y: y + 1 }, { x: x - 1, y }, { x: x + 1, y }]) {
      if (!inFill(size, n.x, n.y)) continue
      const nIdx = cellIndex(size, n.x, n.y)
      if (!visited.has(nIdx) && keyOf(source[nIdx]) === targetKey) queue.push(n)
    }
  }
  return region
}

/** Writes the selection (tiled from `anchor`, or random per cell) into the given cells. */
export function fillCells(
  data: TileMap | undefined,
  size: GridSize,
  cells: Pos[],
  selection: TileSelection,
  mode: PaintMode,
  anchor: Pos
): TileMap | null {
  const draft = new Draft(data, selection.sparse)
  for (const { x, y } of cells) {
    if (inBounds(size, x, y)) draft.set(cellIndex(size, x, y), resolveSourceTile(selection, mode, x, y, anchor))
  }
  return draft.result()
}

/** What an autotile stroke paints (docs/tilesets.md): a set's terrain, or nothing (the eraser, repairing the cells around). */
/**
 * How a terrain bucket sees a cell (`floodRegion`'s `keyOf`): a tile of the set that is all one terrain counts as that
 * terrain, so its variants (grass with flowers) fill as one ground; a tile between terrains, or any other tile, is itself.
 */
export function terrainKeyOf(set: AutotileSet, tilesetId: string): (tile: CopiedTile | undefined) => string {
  return (tile) => {
    const own = tile && tile.tilesetId === tilesetId ? tileAt(set, tile.x, tile.y) : undefined
    if (!own) return tileKey(tile)
    const ids = new Set([...(usesCenter(set.mode) ? [own.center] : []), ...bitsOfMode(set.mode).map((b) => own.bits[b])])
    const [only] = ids
    return ids.size === 1 && only ? `terrain:${only}` : tileKey(tile)
  }
}

export interface AutotileStroke {
  set: AutotileSet
  /** The tileset of the set (its file name). */
  tilesetId: string
  terrain: string | null
  /** Join only along the stroke (`blob` / `sides` sets). */
  path?: boolean
  /** The cell the stroke was at before these cells. */
  prev?: Pos | null
  random?: () => number
}

/**
 * Paints the cells (in stroke order) with an autotile terrain: the painted cells and the cells around them get the tiles the
 * set's solver picks (shared/autotile.ts). Cells a map-cell layer cannot hold are left out. Null when nothing changed.
 */
export function autotilePaint(data: TileMap | undefined, size: GridSize, cells: Pos[], stroke: AutotileStroke): TileMap | null {
  const source = data || {}
  const inside = cells.filter((c) => inBounds(size, c.x, c.y))
  if (inside.length === 0) return null
  const writes = paintAutotile({
    set: stroke.set,
    tilesetId: stroke.tilesetId,
    read: (x, y) => (inBounds(size, x, y) ? source[cellIndex(size, x, y)] : undefined),
    cells: inside,
    terrain: stroke.terrain,
    path: stroke.path,
    prev: stroke.prev,
    random: stroke.random,
  })
  const draft = new Draft(data)
  for (const w of writes) if (inBounds(size, w.x, w.y)) draft.set(cellIndex(size, w.x, w.y), w.tile)
  return draft.result()
}

/**
 * Random paint with a density: each cell of the stamp is painted with a random tile of the selection with chance `density`
 * (0..1), else left as it is. Scatters flowers or rocks over a field. Empty cells of the selection are skipped, not erased.
 */
export function scatterPaint(
  data: TileMap | undefined,
  size: GridSize,
  gridX: number,
  gridY: number,
  selection: TileSelection,
  density: number,
  random: () => number = Math.random
): TileMap | null {
  const tiles = selection.tiles.filter((t): t is CopiedTile => !!t)
  if (tiles.length === 0) return null
  const draft = new Draft(data, selection.sparse)
  for (let dy = 0; dy < selection.height; dy++) {
    for (let dx = 0; dx < selection.width; dx++) {
      const x = gridX + dx
      const y = gridY + dy
      if (!inBounds(size, x, y) || random() >= density) continue
      draft.set(cellIndex(size, x, y), weightedPick(tiles, random) ?? null)
    }
  }
  return draft.result()
}
