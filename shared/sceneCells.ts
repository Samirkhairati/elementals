// Painted cells that travel with a scene (docs/scripting-v2-plan.md S3, docs/maps.md "Tiles in scenes"). A map's TileMap and
// StaticBody key their cells by the map's cell index (`row * width + col`), which needs the map's size. A scene has no map, so its
// layers key them `"col,row"`: offsets from the tile whose anchor is the layer's `cellAnchor` (the scene's origin, (0, 0), in a
// scene file). `translateSubtree` moves the `cellAnchor` like an anchor, so an instance placed on the map carries its cells to its
// own tile; `bakeCells` writes them into map cells where a map is known (the export, the canvas, a scene opened as a document).
// Pure.

import type { NodeCells, SceneNode } from './sceneTree.ts'
import { childrenOf, isContainer } from './sceneTree.ts'

const TILE = 32

/** The layers a scene may hold painted cells in: a TileMap and the map's StaticBody. */
export type SceneCellLayer = Extract<SceneNode, { type: 'tile' | 'collision' }>

export const isSceneCellLayer = (node: SceneNode): node is SceneCellLayer => node.type === 'tile' || node.type === 'collision'

/** An offset key (`"-1,2"`), not a map cell index. */
export const isOffsetCellKey = (key: string): boolean => /^-?\d+,-?\d+$/.test(key)

export const offsetCellKey = (dCol: number, dRow: number): string => `${dCol},${dRow}`

/** The tile an anchor stands on (the nearest one to an anchor off the grid): its feet are at the bottom-centre of it. */
export function anchorTile(anchor: { x: number; y: number }): { col: number; row: number } {
  return { col: Math.round((anchor.x - TILE / 2) / TILE) || 0, row: Math.round(anchor.y / TILE) - 1 }
}

/** A layer's cells as map cells of a `width` x `height` map: the same object when they are map cells already; offsets outside the map are left out. */
export function bakeLayerCells(layer: { data?: NodeCells; cellAnchor?: { x: number; y: number } }, width: number, height: number): NodeCells | undefined {
  const data = layer.data
  if (!data || !layer.cellAnchor) return data
  const origin = anchorTile(layer.cellAnchor)
  const out: NodeCells = {}
  for (const [key, cell] of Object.entries(data)) {
    if (!isOffsetCellKey(key)) continue
    const [dc, dr] = key.split(',').map(Number)
    const col = origin.col + dc
    const row = origin.row + dr
    if (col < 0 || row < 0 || col >= width || row >= height) continue
    out[row * width + col] = cell
  }
  return out
}

const baked = new WeakMap<object, { width: number; height: number; data: NodeCells | undefined }>()

/** `bakeLayerCells`, cached per layer object and map size (the canvas asks every frame). */
export function layerCells(layer: { data?: NodeCells; cellAnchor?: { x: number; y: number } }, width: number, height: number): NodeCells | undefined {
  if (!layer.cellAnchor) return layer.data
  const hit = baked.get(layer)
  if (hit && hit.width === width && hit.height === height) return hit.data
  const data = bakeLayerCells(layer, width, height)
  baked.set(layer, { width, height, data })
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
  const origin = anchorTile(anchor)
  const go = (node: SceneNode): SceneNode => {
    let out = node
    if (isSceneCellLayer(node) && !node.cellAnchor) {
      const data: NodeCells = {}
      for (const [key, cell] of Object.entries(node.data ?? {})) {
        if (isOffsetCellKey(key)) data[key] = cell
        else {
          const k = Number(key)
          if (!Number.isInteger(k) || k < 0) continue
          data[offsetCellKey((k % width) - origin.col, Math.floor(k / width) - origin.row)] = cell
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
