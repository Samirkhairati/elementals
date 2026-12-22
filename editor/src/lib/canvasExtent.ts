// The infinite canvas (docs/scenes-and-maps-plan.md phase 3): painted cells may sit anywhere, left of and above the map too,
// and the map's width x height is only its bounds (what the game gets). Drawing a layer needs its cells as a grid that covers
// them, wherever they are (`layerTileGrid`), and the view needs the box of everything there is (`contentRect`). Pure, cached.

import type { MapData } from '@/types/editor'
import { anchorCell, cellSizeOf, cellsPerTile, isOffsetCellKey } from '../../../shared/cellKeys'
import type { CellsLayer } from '../../../shared/sceneCells'
import { isDataLayer, type DataLayerNode, type NodeCells, type SceneNode } from '../../../shared/sceneTree'
import { TILE_SIZE } from '../../../shared/engine/constants'
import { mapPixelSize } from '../../../shared/mapSize'
import { sceneIndex } from './sceneIndex'

/** A layer's cells as a grid: `cols` x `rows` cells of `cell` px from cell (`col0`, `row0`), keyed `(row - row0) * cols + (col - col0)`. */
export interface TileGrid {
  col0: number
  row0: number
  cols: number
  rows: number
  /** The size of its cells in pixels: 32, or a TileMap's finer `cellSize`. */
  cell: number
  data: NodeCells
}

const EMPTY: NodeCells = {}
const grids = new WeakMap<object, { x: number; y: number; width: number; height: number; grid: TileGrid }>()

/**
 * The grid of a layer's cells on a `width` x `height` map. Map cells (no `cellAnchor`) are the map itself; offset cells cover the
 * box of the painted cells, wherever it is. Cached per cells object, anchor and map size (the canvas asks every frame).
 */
export function layerTileGrid(layer: CellsLayer, mapWidth: number, mapHeight: number): TileGrid {
  const data = layer.data
  const cell = cellSizeOf(layer)
  const width = mapWidth * cellsPerTile(layer)
  const height = mapHeight * cellsPerTile(layer)
  if (!data) return { col0: 0, row0: 0, cols: width, rows: height, cell, data: EMPTY }
  const anchor = layer.cellAnchor
  if (!anchor) return { col0: 0, row0: 0, cols: width, rows: height, cell, data }
  const hit = grids.get(data)
  if (hit && hit.x === anchor.x && hit.y === anchor.y && hit.width === width && hit.height === height && hit.grid.cell === cell) return hit.grid
  const origin = anchorCell(anchor, cell)
  const cells: Array<[number, number, NodeCells[string]]> = []
  let minC = Infinity
  let minR = Infinity
  let maxC = -Infinity
  let maxR = -Infinity
  for (const [key, tile] of Object.entries(data)) {
    if (!isOffsetCellKey(key)) continue
    const comma = key.indexOf(',')
    const col = origin.col + Number(key.slice(0, comma))
    const row = origin.row + Number(key.slice(comma + 1))
    cells.push([col, row, tile])
    if (col < minC) minC = col
    if (row < minR) minR = row
    if (col > maxC) maxC = col
    if (row > maxR) maxR = row
  }
  let grid: TileGrid
  if (cells.length === 0) grid = { col0: 0, row0: 0, cols: width, rows: height, cell, data: EMPTY }
  else {
    const cols = maxC - minC + 1
    const out: NodeCells = {}
    for (const [col, row, tile] of cells) out[(row - minR) * cols + (col - minC)] = tile
    grid = { col0: minC, row0: minR, cols, rows: maxR - minR + 1, cell, data: out }
  }
  grids.set(data, { x: anchor.x, y: anchor.y, width, height, grid })
  return grid
}

/** The cell of a grid at a column and row (none off the grid). */
export function gridCell(grid: TileGrid, col: number, row: number): NodeCells[string] | undefined {
  const c = col - grid.col0
  const r = row - grid.row0
  if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return undefined
  return grid.data[r * grid.cols + c]
}

/** The used box of a layer in its cells (inclusive), or null when it has no cells. */
export function usedTileRect(layer: CellsLayer, width: number, height: number): { col0: number; row0: number; col1: number; row1: number } | null {
  const grid = layerTileGrid(layer, width, height)
  if (grid.data === EMPTY || Object.keys(grid.data).length === 0) return null
  if (layer.cellAnchor) return { col0: grid.col0, row0: grid.row0, col1: grid.col0 + grid.cols - 1, row1: grid.row0 + grid.rows - 1 }
  // map cells: the box of the painted indexes
  let minC = Infinity
  let minR = Infinity
  let maxC = -Infinity
  let maxR = -Infinity
  for (const key of Object.keys(grid.data)) {
    const i = Number(key)
    const col = i % grid.cols
    const row = Math.floor(i / grid.cols)
    if (col < minC) minC = col
    if (row < minR) minR = row
    if (col > maxC) maxC = col
    if (row > maxR) maxR = row
  }
  return { col0: minC, row0: minR, col1: maxC, row1: maxR }
}

export interface PixelRect {
  x: number
  y: number
  width: number
  height: number
}

const contents = new WeakMap<object, { width: number; height: number; rect: PixelRect }>()

/**
 * Everything the map holds, in map pixels: its bounds, every painted cell, entity, Node anchor, picture and collision shape.
 * What zoom reset fits and the minimap shows. Cached per tree and size.
 */
export function contentRect(map: Pick<MapData, 'width' | 'height' | 'nodes' | 'pixelWidth' | 'pixelHeight'>): PixelRect {
  const hit = contents.get(map.nodes)
  if (hit && hit.width === map.width && hit.height === map.height) return hit.rect
  const px = mapPixelSize(map)
  let x0 = 0
  let y0 = 0
  let x1 = px.width
  let y1 = px.height
  const add = (x: number, y: number, pad = 0) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    x0 = Math.min(x0, x - pad)
    y0 = Math.min(y0, y - pad)
    x1 = Math.max(x1, x + pad)
    y1 = Math.max(y1, y + pad)
  }
  const index = sceneIndex(map.nodes)
  for (const layer of index.layers) {
    if (!isDataLayer(layer)) continue
    const used = usedTileRect(layer as DataLayerNode, map.width, map.height)
    if (!used) continue
    const cell = cellSizeOf(layer)
    add(used.col0 * cell, used.row0 * cell)
    add((used.col1 + 1) * cell, (used.row1 + 1) * cell)
  }
  // (a shape inside an entity's StaticBody or Area is relative to the entity, which is counted already)
  const walk = (nodes: readonly SceneNode[], inBody: boolean) => {
    for (const n of nodes) {
      if (n.type === 'entity' || n.type === 'picture' || n.type === 'pluginNode') add(n.x, n.y, TILE_SIZE / 2)
      else if ((n.type === 'group' || n.type === 'instance') && (n.x !== undefined || n.y !== undefined)) add(n.x ?? 0, n.y ?? 0, TILE_SIZE / 2)
      else if (n.type === 'collisionShape' && !inBody) for (const p of n.points) add(p.x, p.y)
      if ('children' in n && Array.isArray(n.children)) walk(n.children as SceneNode[], inBody || n.type === 'body' || n.type === 'area')
    }
  }
  walk(map.nodes, false)
  const rect = { x: Math.floor(x0), y: Math.floor(y0), width: Math.ceil(x1 - x0), height: Math.ceil(y1 - y0) }
  contents.set(map.nodes, { width: map.width, height: map.height, rect })
  return rect
}
