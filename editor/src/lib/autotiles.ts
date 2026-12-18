// The editor's side of autotiles (docs/autotiles.md, shared/autotile.ts): the terrain picked for painting, reading the sets
// of the loaded tilesets, and what the toolbar offers for a picked terrain.

import { cleanAutotileSets, type AutotileSet } from '../../../shared/autotile'
import type { TilesetData } from '@/types/editor'

/** The terrain the paint tools paint while one is picked (instead of the tile selection). */
export interface AutotileBrush {
  /** The tileset's file name (what painted tiles store). */
  tilesetId: string
  setId: string
  terrain: string
}

/** What the paint tools paint on a TileMap: tiles picked in the tileset, or a terrain of an autotile set. */
export type PaintSource = 'tiles' | 'terrains'

/** How a picked terrain's brush joins: Connect joins everything it touches, Path only along the stroke. */
export type AutotileJoin = 'connect' | 'path'

/** The tilesets as listed, with their autotile sets read and cleaned. */
export function withAutotiles<T extends { autotiles?: unknown }>(list: readonly T[]): (Omit<T, 'autotiles'> & { autotiles?: AutotileSet[] })[] {
  return list.map((t) => {
    const sets = cleanAutotileSets(t.autotiles)
    const { autotiles: _raw, ...rest } = t
    return sets.length > 0 ? { ...rest, autotiles: sets } : rest
  })
}

/** The set a brush paints with, if its tileset and set still exist. */
export function brushSet(tilesets: readonly Pick<TilesetData, 'fileName' | 'autotiles'>[], brush: AutotileBrush | null): AutotileSet | null {
  if (!brush) return null
  const set = tilesets.find((t) => t.fileName === brush.tilesetId)?.autotiles?.find((s) => s.id === brush.setId)
  return set && set.terrains.some((t) => t.id === brush.terrain) ? set : null
}

/** Path painting only means something where cells join by their sides. */
export const offersPath = (set: AutotileSet | null): boolean => !!set && set.mode !== 'corners'
