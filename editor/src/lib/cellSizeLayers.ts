// Cell sizes in the editor (docs/tilesets.md "Cell size"): their names, setting a TileMap's, and the toolbar's switch. A TileMap
// has one cell size, so painting finer (16 or 8 px) over a 32 px ground means a second TileMap: the switch finds the one that
// goes with the active TileMap, or makes it. `offeredTilesets` is what the paint panels list for a size.

import type { SceneNode, TileLayerNode } from '../../../shared/sceneTree'
import { childrenOf, insertNode, locate } from '../../../shared/sceneTree'
import { cellSizeOf, storedCellSize, type CellSize } from '../../../shared/cellKeys'
import { paintsAt, type TilePattern } from '../../../shared/tileset'
import type { TilesetData } from '@/types/editor'
import { makeNode, patchNode, uniqueName } from './sceneOps'

export const cellSizeLabel = (size: CellSize): string => `${size} px`

/** What each size is, for tooltips. */
export const CELL_SIZE_TITLES: Record<CellSize, string> = {
  32: '32 px cells: one per map tile',
  16: '16 px cells: four to a map tile (half the grid)',
  8: '8 px cells: sixteen to a map tile (a quarter of the grid)',
}

const SUFFIX = / \((?:32|16|8) px\)$/
/** "Ground (16 px)" -> "Ground": TileMaps the switch made share the name of the one they were made from. */
const baseName = (name: string) => name.replace(SUFFIX, '')

/** The TileMap with cells of `size` px (its cells keep their columns and rows). */
export function withCellSize(layer: TileLayerNode, size: CellSize): TileLayerNode {
  const { cellSize: _old, ...rest } = layer
  const cellSize = storedCellSize(size)
  return cellSize ? { ...rest, cellSize } : rest
}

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
  if (isEmpty(active)) return { nodes: patchNode(nodes, active.id, { cellSize: storedCellSize(size) }), id: active.id }
  if (beside.length > 0) return { nodes, id: beside[0].node.id }

  const id = newId()
  const name = uniqueName(`${baseName(active.name)} (${cellSizeLabel(size)})`, new Set(siblings.map((n) => n.name)))
  // Same grid start and depth as the layer it goes on: equal z keeps the list's order, so it draws on top of it.
  const layer = withCellSize({ ...(makeNode('tile', id, name) as TileLayerNode), ...(active.cellAnchor && { cellAnchor: active.cellAnchor }), ...(active.z !== undefined && { z: active.z }) }, size)
  const next = insertNode(nodes, at.parent?.id ?? null, layer, at.index + 1)
  return next === nodes ? { nodes, id: null } : { nodes: next, id }
}

/**
 * The tilesets the paint panels list for a TileMap of `size` px cells (null = no TileMap: all of them): the ones enabled for it
 * in the Database. A folder goes when it has tilesets but none of them is listed.
 */
export function offeredTilesets<T extends Pick<TilesetData, 'folderPath' | 'cellSizes'>>(tilesets: readonly T[], folders: readonly string[], size: CellSize | null): { tilesets: T[]; folders: string[] } {
  const offered = size === null ? [...tilesets] : tilesets.filter((t) => paintsAt(t, size))
  const within = (list: readonly T[], folder: string) => list.some((t) => t.folderPath === folder || t.folderPath?.startsWith(`${folder}/`))
  return { tilesets: offered, folders: folders.filter((f) => within(offered, f) || !within(tilesets, f)) }
}

/** The patterns the Patterns tab lists for a cell size: the ones whose tilesets are all enabled for it. */
export function offeredPatterns(patterns: readonly TilePattern[], tilesets: readonly Pick<TilesetData, 'fileName' | 'cellSizes'>[], size: CellSize | null): readonly TilePattern[] {
  if (size === null) return patterns
  const off = new Set(tilesets.filter((t) => !paintsAt(t, size)).map((t) => t.fileName))
  return off.size === 0 ? patterns : patterns.filter((p) => !Object.values(p.cells).some((c) => off.has(c.tilesetId)))
}
