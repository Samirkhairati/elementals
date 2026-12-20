// The editor's side of autotiles (docs/autotiles.md, shared/autotile.ts): the terrain picked for painting, reading the sets
// of the loaded tilesets, and what the toolbar offers for a picked terrain.

import { cleanAutotileSets, type AutotileSet } from '../../../shared/autotile'
import { cleanAtlas, cleanTiles, isDefaultAtlas, type TileAtlas, type TileData } from '../../../shared/tileset'
import type { TilesetData } from '@/types/editor'
import { setTilesetLooks } from './tileDraw'

/** The terrain the paint tools paint while one is picked (instead of the tile selection). */
export interface AutotileBrush {
  /** The tileset's file name (what painted tiles store). */
  tilesetId: string
  setId: string
  terrain: string
}

/**
 * What the paint tools paint on a TileMap, Godot's TileMap panel tabs: tiles picked in the tileset, a saved pattern, or a
 * terrain of a terrain set.
 */
export type PaintSource = 'tiles' | 'patterns' | 'terrains'

/** How a picked terrain's brush joins: Connect joins everything it touches, Path only along the stroke. */
export type AutotileJoin = 'connect' | 'path'

type Cleaned<T> = Omit<T, 'autotiles' | 'atlas' | 'tiles'> & { autotiles?: AutotileSet[]; atlas?: TileAtlas; tiles?: Record<string, TileData> }

/** The tilesets as listed, with their autotile sets, atlas and tiles' data read and cleaned (defaults left out). */
export function withAutotiles<T extends { autotiles?: unknown; atlas?: unknown; tiles?: unknown }>(list: readonly T[]): Cleaned<T>[] {
  return list.map((t) => {
    const sets = cleanAutotileSets(t.autotiles)
    const atlas = cleanAtlas(t.atlas)
    const tiles = cleanTiles(t.tiles)
    const { autotiles: _raw, atlas: _a, tiles: _t, ...rest } = t
    return {
      ...rest,
      ...(sets.length > 0 ? { autotiles: sets } : {}),
      ...(isDefaultAtlas(atlas) ? {} : { atlas }),
      ...(Object.keys(tiles).length > 0 ? { tiles } : {}),
    }
  })
}

/** The tilesets as listed, read and cleaned, and handed to the tile drawing (lib/tileDraw.ts): what every loader calls. */
export function readTilesets<T extends { fileName: string; autotiles?: unknown; atlas?: unknown; tiles?: unknown }>(list: readonly T[]): Cleaned<T>[] {
  const read = withAutotiles(list)
  setTilesetLooks(read)
  return read
}

/** The set a brush paints with, if its tileset and set still exist. */
export function brushSet(tilesets: readonly Pick<TilesetData, 'fileName' | 'autotiles'>[], brush: AutotileBrush | null): AutotileSet | null {
  if (!brush) return null
  const set = tilesets.find((t) => t.fileName === brush.tilesetId)?.autotiles?.find((s) => s.id === brush.setId)
  return set && set.terrains.some((t) => t.id === brush.terrain) ? set : null
}

/** Path painting only means something where cells join by their sides. */
export const offersPath = (set: AutotileSet | null): boolean => !!set && set.mode !== 'corners'
