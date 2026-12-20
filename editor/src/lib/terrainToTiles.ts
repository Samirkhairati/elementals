// "Move kinds to the tiles" (docs/tilesets.md "Custom data"): the old Terrain node named its painted tiles' kinds of ground
// ("tall grass", "ice") per map; Godot keeps that on the tiles themselves, as custom data. This moves a Terrain node's kinds
// into its tilesets' `ground` data layer, so every map that paints those tiles gets the ground, and makes the node an ordinary
// TileMapLayer. Pure: the editor writes the tilesets and commits the tree.

import type { TilesetData } from '@/types/editor'
import { cleanTerrainKinds } from '../../../shared/terrain'
import { GROUND_LAYER, patchTileData, tileKey, type TileData } from '../../../shared/tileset'
import type { SceneNode, TerrainNode, TileLayerNode } from '../../../shared/sceneTree'

export interface KindsToTilesPlan {
  /** The tilesets whose tiles get a ground, with all their tiles' data after the change. */
  tilesets: { tileset: TilesetData; tiles: Record<string, TileData> }[]
  /** Tiles that already had another ground: they keep it (`tileset:x,y`, the ground kept, the one not moved). */
  conflicts: { key: string; kept: string; dropped: string }[]
  /** Kinds of tilesets the project no longer has. */
  missing: string[]
  /** How many tiles got a ground. */
  moved: number
}

/** What moving a Terrain node's kinds to the tiles changes. */
export function planKindsToTiles(node: Pick<TerrainNode, 'kinds'>, tilesets: readonly TilesetData[]): KindsToTilesPlan {
  const byTileset = new Map<string, Record<string, TileData>>()
  const conflicts: KindsToTilesPlan['conflicts'] = []
  const missing: string[] = []
  let moved = 0
  for (const [key, name] of Object.entries(cleanTerrainKinds(node.kinds))) {
    const m = /^(.*):(\d+),(\d+)$/.exec(key)
    if (!m) continue
    const [, tilesetId, xs, ys] = m
    const tileset = tilesets.find((t) => t.fileName === tilesetId)
    if (!tileset) {
      missing.push(key)
      continue
    }
    const x = Number(xs)
    const y = Number(ys)
    const tiles = byTileset.get(tilesetId) ?? tileset.tiles ?? {}
    const had = tiles[tileKey(x, y)]?.data?.[GROUND_LAYER]
    if (had === name) continue
    if (had !== undefined && had !== '') {
      conflicts.push({ key, kept: String(had), dropped: name })
      continue
    }
    const data = { ...(tiles[tileKey(x, y)]?.data ?? {}), [GROUND_LAYER]: name }
    byTileset.set(tilesetId, patchTileData(tiles, x, y, { data }))
    moved++
  }
  return {
    tilesets: [...byTileset].map(([id, tiles]) => ({ tileset: tilesets.find((t) => t.fileName === id)!, tiles })),
    conflicts,
    missing,
    moved,
  }
}

/** The Terrain node as a TileMapLayer: the same tiles, no kinds (they are on the tiles now). */
export function terrainAsTileLayer(node: TerrainNode): SceneNode {
  const { kinds: _kinds, type: _type, ...rest } = node
  const layer: TileLayerNode = { ...rest, type: 'tile' } as TileLayerNode
  return layer
}
