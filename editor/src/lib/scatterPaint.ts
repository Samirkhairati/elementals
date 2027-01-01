// Painting the area of a Scatter node (docs/scatter.md "The area") with cells of 32, 16 or 8 px. The brush size is a choice of the
// moment, not of the node: the node keeps its cells as fine as the finest brush that touched it (`cellSize`), so a 32 px field can
// have an 8 px edge in one node. Pure; the same node comes back when nothing changed.

import type { Pos } from '@/types/editor'
import type { NodeCells, ScatterNode } from '../../../shared/sceneTree'
import { cellKey, cellPos, cellSizeOf, storedCellSize, type CellSize } from '../../../shared/cellKeys'
import { floodRegion, layerGrid } from './paintOps'

const MARK = { tilesetId: '__collision__', x: 0, y: 0 } as const

interface MapTiles {
  width: number
  height: number
}

/** The node with its cells split into cells of `size` px (the same node when they are that fine already). */
export function withFinerCells(node: ScatterNode, size: CellSize, mapWidth: number): ScatterNode {
  const old = cellSizeOf(node)
  if (size >= old) return node
  const { cellSize: _old, ...rest } = node
  const next: ScatterNode = { ...rest, cellSize: storedCellSize(size) }
  if (!node.data) return next
  const per = old / size
  const data: NodeCells = {}
  for (const [key, cell] of Object.entries(node.data)) {
    const at = cellPos(node, key, mapWidth)
    if (!at) continue
    for (let r = 0; r < per; r++) for (let c = 0; c < per; c++) {
      const k = cellKey(next, at.col * per + c, at.row * per + r, mapWidth)
      if (k !== null) data[k] = cell
    }
  }
  return { ...next, data }
}

/** Adds (`on`) or takes away `cells`, counted in cells of `brush` px. */
export function paintScatterArea(node: ScatterNode, map: MapTiles, brush: CellSize, on: boolean, cells: readonly Pos[]): ScatterNode {
  const fine = withFinerCells(node, brush, map.width)
  const per = brush / cellSizeOf(fine)
  const grid = layerGrid(map, fine)
  const edge = fine.cellAnchor ? null : { cols: (map.width * 32) / cellSizeOf(fine), rows: (map.height * 32) / cellSizeOf(fine) }
  const data: NodeCells = { ...fine.data }
  let changed = false
  for (const { x, y } of cells) {
    for (let r = 0; r < per; r++) for (let c = 0; c < per; c++) {
      const col = x * per + c
      const row = y * per + r
      if (edge && (col < 0 || row < 0 || col >= edge.cols || row >= edge.rows)) continue
      const key = cellKey(grid, col, row, map.width)
      if (key === null || !!data[key] === on) continue
      if (on) data[key] = { ...MARK }
      else delete data[key]
      changed = true
    }
  }
  return changed ? { ...fine, data } : node
}

/** Fills the empty region around a cell of `brush` px (4-connected), as far as the map and what is painted reach. */
export function fillScatterArea(node: ScatterNode, map: MapTiles, brush: CellSize, at: Pos): ScatterNode {
  const size = cellSizeOf(node)
  const scale = brush / size
  const start = { x: Math.floor(at.x * scale), y: Math.floor(at.y * scale) }
  const region = floodRegion(node.data, layerGrid(map, node), start.x, start.y, (tile) => (tile ? 'on' : 'off'))
  return region ? paintScatterArea(node, map, size, true, region) : node
}
