// The toolbar's Cell size switch (docs/tilesets.md "Cell size"). A TileMap has one cell size, so painting finer (16 or 8 px)
// over a 32 px ground means a second TileMap: the switch finds the one that goes with the active TileMap, or makes it.

import type { SceneNode, TileLayerNode } from '../../../shared/sceneTree'
import { childrenOf, insertNode, locate } from '../../../shared/sceneTree'
import { cellSizeOf, type CellSize } from '../../../shared/cellKeys'
import { makeNode, patchNode, uniqueName } from './sceneOps'

const SUFFIX = / \((?:32|16|8) px\)$/
/** "Ground (16 px)" -> "Ground": TileMaps the switch made share the name of the one they were made from. */
const baseName = (name: string) => name.replace(SUFFIX, '')

const isEmpty = (layer: TileLayerNode) => Object.keys(layer.data ?? {}).length === 0

/**
 * The TileMap to paint on for cells of `size` px, starting from the active one:
 * 1. the active one, when it has that size;
 * 2. the one beside it that goes with it by name ("Ground" and "Ground (16 px)");
 * 3. the active one with its size changed, while nothing is painted on it;
 * 4. the nearest TileMap beside it with that size (above first) that can be painted on;
 * 5. a new one right above it.
 * `id` is null when `activeId` is no TileMap. The same tree comes back when nothing was made or changed.
 */
export function layerForCellSize(nodes: SceneNode[], activeId: string | null, size: CellSize, newId: () => string): { nodes: SceneNode[]; id: string | null } {
  const at = activeId ? locate(nodes, activeId) : undefined
  if (!at || at.node.type !== 'tile') return { nodes, id: null }
  const active = at.node
  if (cellSizeOf(active) === size) return { nodes, id: active.id }

  const siblings = at.parent ? childrenOf(at.parent) : nodes
  const beside = siblings
    .map((node, index) => ({ node, index }))
    .filter((s): s is { node: TileLayerNode; index: number } => s.node.type === 'tile' && s.node.id !== active.id && cellSizeOf(s.node) === size && s.node.locked !== true && s.node.visible !== false)
    .sort((a, b) => Math.abs(a.index - at.index) - Math.abs(b.index - at.index) || b.index - a.index)
  const pair = beside.find((s) => baseName(s.node.name) === baseName(active.name))
  if (pair) return { nodes, id: pair.node.id }
  if (isEmpty(active)) return { nodes: patchNode(nodes, active.id, { cellSize: size === 32 ? undefined : size }), id: active.id }
  if (beside.length > 0) return { nodes, id: beside[0].node.id }

  const id = newId()
  const name = uniqueName(`${baseName(active.name)} (${size} px)`, new Set(siblings.map((n) => n.name)))
  // Same grid start and depth as the layer it goes on: equal z keeps the list's order, so it draws on top of it.
  const layer = { ...makeNode('tile', id, name), ...(active.cellAnchor ? { cellAnchor: active.cellAnchor } : {}), ...(active.z !== undefined ? { z: active.z } : {}), ...(size === 32 ? {} : { cellSize: size }) } as TileLayerNode
  const next = insertNode(nodes, at.parent?.id ?? null, layer, at.index + 1)
  return next === nodes ? { nodes, id: null } : { nodes: next, id }
}
