// Painted cells that travel with a scene (docs/scripting-v2-plan.md S3, docs/maps.md "Tiles in scenes"). A map's TileMap and
// StaticBody key their cells by the map's cell index (`row * width + col`), which needs the map's size. A scene has no map, so its
// layers key them `"col,row"`: offsets from the tile whose anchor is the layer's `cellAnchor` (the scene's origin, (0, 0), in a
// scene file). `translateSubtree` moves the `cellAnchor` like an anchor, so an instance placed on the map carries its cells to its
// own tile; `bakeCells` writes them into map cells where a map is known (the export, the canvas, a scene opened as a document).
// Pure.

import type { NodeCells, SceneNode } from './sceneTree.ts'
import { childrenOf, isContainer } from './sceneTree.ts'
import { anchorCell, cellPos, cellSizeOf, cellsPerTile, isOffsetCellKey, offsetCellKey } from './cellKeys.ts'

export { anchorCell, anchorTile, cellAnchorOf, cellAt, cellKey, cellOrigin, cellPos, cellSizeOf, cellsPerTile, isOffsetCellKey, offsetCellKey } from './cellKeys.ts'

const TILE = 32

/** The layers a scene may hold painted cells in: a TileMap and the map's StaticBody. */
export type SceneCellLayer = Extract<SceneNode, { type: 'tile' | 'collision' }>

export const isSceneCellLayer = (node: SceneNode): node is SceneCellLayer => node.type === 'tile' || node.type === 'collision'



/** What the cell functions need of a layer. */
export type CellsLayer = { data?: NodeCells; cellAnchor?: { x: number; y: number }; cellSize?: number }

/**
 * A layer's cells as map cells of a `width` x `height` tiles map (indexes over the layer's own cells: a 16 px TileMap has twice
 * the columns): the same object when they are map cells already; offsets outside the map are left out.
 */
export function bakeLayerCells(layer: CellsLayer, width: number, height: number): NodeCells | undefined {
  const data = layer.data
  if (!data || !layer.cellAnchor) return data
  const origin = anchorCell(layer.cellAnchor, cellSizeOf(layer))
  const cols = width * cellsPerTile(layer)
  const rows = height * cellsPerTile(layer)
  const out: NodeCells = {}
  for (const [key, cell] of Object.entries(data)) {
    if (!isOffsetCellKey(key)) continue
    const [dc, dr] = key.split(',').map(Number)
    const col = origin.col + dc
    const row = origin.row + dr
    if (col < 0 || row < 0 || col >= cols || row >= rows) continue
    out[row * cols + col] = cell
  }
  return out
}

const baked = new WeakMap<object, { x: number; y: number; size: number; width: number; height: number; data: NodeCells | undefined }>()

/** `bakeLayerCells`, cached per cells object, anchor and map size (the canvas asks every frame; a moved layer keeps its cells object). */
export function layerCells(layer: CellsLayer, width: number, height: number): NodeCells | undefined {
  const anchor = layer.cellAnchor
  if (!anchor || !layer.data) return layer.data
  const size = cellSizeOf(layer)
  const hit = baked.get(layer.data)
  if (hit && hit.x === anchor.x && hit.y === anchor.y && hit.size === size && hit.width === width && hit.height === height) return hit.data
  const data = bakeLayerCells(layer, width, height)
  baked.set(layer.data, { x: anchor.x, y: anchor.y, size, width, height, data })
  return data
}

/** The tree with every layer's offset cells written into map cells (and its `cellAnchor` dropped); the same array when none has any. */
export function bakeCells(nodes: SceneNode[], width: number, height: number): SceneNode[] {
  let changed = false
  const go = (node: SceneNode): SceneNode => {
    let out = node
    if (isSceneCellLayer(node) && node.cellAnchor) {
      const { cellAnchor: _a, ...rest } = node
      const data = bakeLayerCells(node, width, height)
      out = (data ? { ...rest, data } : rest) as SceneNode
    }
    if (isContainer(out)) {
      const kids = childrenOf(out) as SceneNode[]
      const next = kids.map(go)
      if (next.some((c, i) => c !== kids[i])) out = { ...out, children: next } as SceneNode
    }
    if (out !== node) changed = true
    return out
  }
  const result = nodes.map(go)
  return changed ? result : nodes
}

/**
 * The tree's map cells (of a `width` tiles wide map) as offsets from the tile `anchor` stands on (a scene document saved back, a
 * branch saved as a scene): every TileMap and StaticBody gets `"col,row"` keys and `cellAnchor` = `anchor`, which moves with the
 * tree from then on. A layer that has offsets already keeps them.
 */
export function cellsAsOffsets(nodes: SceneNode[], anchor: { x: number; y: number }, width: number): SceneNode[] {
  const go = (node: SceneNode): SceneNode => {
    let out = node
    if (isSceneCellLayer(node) && !node.cellAnchor) {
      const data: NodeCells = {}
      const origin = anchorCell(anchor, cellSizeOf(node))
      for (const [key, cell] of Object.entries(node.data ?? {})) {
        if (isOffsetCellKey(key)) data[key] = cell
        else {
          const at = cellPos(node, key, width)
          if (at) data[offsetCellKey(at.col - origin.col, at.row - origin.row)] = cell
        }
      }
      out = { ...node, data, cellAnchor: { x: anchor.x, y: anchor.y } } as SceneNode
    }
    if (isContainer(out)) {
      const kids = childrenOf(out) as SceneNode[]
      out = { ...out, children: kids.map(go) } as SceneNode
    }
    return out
  }
  return nodes.map(go)
}

// ── one way to read and write a cell, whichever way the layer keys them ────────────────────────────────────────────
// The editor keeps every TileMap and StaticBody of an open map in offset cells (docs/scenes-and-maps-plan.md phase 2): their
// `cellAnchor` is the map's first tile (`MAP_CELL_ANCHOR`), so an offset is the map column and row, and a Node moving carries
// them like any anchor. Files keep map cells: `withOffsetCells` on open, `withMapCells` on save (a moved layer keeps its
// offsets). Code that reads or writes a
// cell by column and row goes through `cellPos` / `cellKey`, which work for both kinds of layer.

/** The anchor of the map's first tile (0, 0): a layer with it keys its cells by the map column and row. */
export const MAP_CELL_ANCHOR = { x: TILE / 2, y: TILE } as const


/**
 * A map's tree as the editor holds it: every TileMap and StaticBody keyed by offsets from the map's first tile
 * (`cellAnchor` = `MAP_CELL_ANCHOR`). A layer without `data` stays without, a layer with offsets already is left alone, and
 * `data` keeps its place among the node's fields, so `withMapCells` gives the file back as it was. The same array when
 * nothing changes.
 */
export function withOffsetCells(nodes: SceneNode[], width: number): SceneNode[] {
  let changed = false
  const go = (node: SceneNode): SceneNode => {
    let out = node
    if (isSceneCellLayer(node) && !node.cellAnchor) {
      let data: NodeCells | undefined
      if (node.data) {
        data = {}
        for (const [key, cell] of Object.entries(node.data)) {
          const at = cellPos(node, key, width)
          if (at) data[offsetCellKey(at.col, at.row)] = cell
        }
      }
      out = (data ? { ...node, data, cellAnchor: { ...MAP_CELL_ANCHOR } } : { ...node, cellAnchor: { ...MAP_CELL_ANCHOR } }) as SceneNode
    }
    if (isContainer(out)) {
      const kids = childrenOf(out) as SceneNode[]
      const next = kids.map(go)
      if (next.some((c, i) => c !== kids[i])) out = { ...out, children: next } as SceneNode
    }
    if (out !== node) changed = true
    return out
  }
  const result = nodes.map(go)
  return changed ? result : nodes
}

/**
 * The editor's tree back as a map file keeps it: a layer still on the map's first tile (`MAP_CELL_ANCHOR`) with every cell on
 * the map is written in map cells, so an untouched map is saved byte for byte as it was. A moved TileMap or StaticBody, or one
 * with cells off the map, keeps its offsets and `cellAnchor` (nothing is lost; the export and the canvas bake them). The same
 * array when nothing changes.
 */
export function withMapCells(nodes: SceneNode[], width: number, height: number): SceneNode[] {
  let changed = false
  const go = (node: SceneNode): SceneNode => {
    let out = node
    if (isSceneCellLayer(node) && node.cellAnchor && fitsAsMapCells(node, width, height)) {
      const { cellAnchor: _a, ...rest } = node
      out = (node.data ? { ...rest, data: bakeLayerCells(node, width, height) } : rest) as SceneNode
    }
    if (isContainer(out)) {
      const kids = childrenOf(out) as SceneNode[]
      const next = kids.map(go)
      if (next.some((c, i) => c !== kids[i])) out = { ...out, children: next } as SceneNode
    }
    if (out !== node) changed = true
    return out
  }
  const result = nodes.map(go)
  return changed ? result : nodes
}

/** Whether a layer can be written in map cells without losing anything: on the map's first tile, every cell on the map. */
function fitsAsMapCells(layer: CellsLayer, width: number, height: number): boolean {
  const at = layer.cellAnchor
  if (!at || at.x !== MAP_CELL_ANCHOR.x || at.y !== MAP_CELL_ANCHOR.y) return false
  const per = cellsPerTile(layer)
  for (const key of Object.keys(layer.data ?? {})) {
    const pos = cellPos(layer, key, width)
    if (!pos || pos.col < 0 || pos.row < 0 || pos.col >= width * per || pos.row >= height * per) return false
  }
  return true
}

/**
 * The cells a layer has painted, in its own cells: from (`minCol`, `minRow`) to (`maxCol`, `maxRow`), both included, and the
 * count; null when it has none. Godot's `get_used_rect()`.
 */
export function usedCells(layer: CellsLayer, width: number): { minCol: number; minRow: number; maxCol: number; maxRow: number; count: number } | null {
  let out: { minCol: number; minRow: number; maxCol: number; maxRow: number; count: number } | null = null
  for (const key of Object.keys(layer.data ?? {})) {
    const at = cellPos(layer, key, width)
    if (!at) continue
    if (!out) out = { minCol: at.col, minRow: at.row, maxCol: at.col, maxRow: at.row, count: 0 }
    out.minCol = Math.min(out.minCol, at.col)
    out.minRow = Math.min(out.minRow, at.row)
    out.maxCol = Math.max(out.maxCol, at.col)
    out.maxRow = Math.max(out.maxRow, at.row)
    out.count++
  }
  return out
}
