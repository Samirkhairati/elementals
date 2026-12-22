// The editor's side of autotiles (docs/tilesets.md, shared/autotile.ts): the terrain picked for painting, reading the sets
// of the loaded tilesets, and what the toolbar offers for a picked terrain.

import { cleanAutotileSets, type AutotileSet } from '../../../shared/autotile'
import { cleanTilesetMeta, isDefaultAtlas } from '../../../shared/tileset'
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

/** A tileset's metadata as the editor API lists it: stored values, not checked yet. */
interface RawMeta {
  autotiles?: unknown
  atlas?: unknown
  tiles?: unknown
  cellSizes?: unknown
}
type Cleaned<T> = Omit<T, keyof RawMeta> & Pick<TilesetData, keyof RawMeta>

/** The tilesets as listed, with their autotile sets, atlas, tiles' data and cell sizes read and cleaned (defaults left out). */
export function withAutotiles<T extends RawMeta>(list: readonly T[]): Cleaned<T>[] {
  return list.map((t) => {
    const { autotiles, atlas: _a, tiles: _t, cellSizes: _c, ...rest } = t
    const sets = cleanAutotileSets(autotiles)
    const { atlas, tiles, cellSizes } = cleanTilesetMeta(t)
    return {
      ...rest,
      ...(sets.length > 0 ? { autotiles: sets } : {}),
      ...(isDefaultAtlas(atlas) ? {} : { atlas }),
      ...(Object.keys(tiles).length > 0 ? { tiles } : {}),
      ...(cellSizes ? { cellSizes } : {}),
    }
  })
}

/** The tilesets as listed, read and cleaned, and handed to the tile drawing (lib/tileDraw.ts): what every loader calls. */
export function readTilesets<T extends RawMeta & { fileName: string }>(list: readonly T[]): Cleaned<T>[] {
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
