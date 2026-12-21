// Tall tiles of a terrain set (docs/tilesets.md "Terrains"): a cliff edge is labelled on its top cell and its wall is the
// cell below. A big tile draws up from the cell it is painted on, so without a texture origin the wall sits on the painted
// cell and the edge covers the row above, inner corners included. Pure.

import type { AutotileSet, AutotileTile } from '../../../shared/autotile'
import { CELL, parseTileKey, patchTileData, sizeOf, tileKey, type TileData } from '../../../shared/tileset'

type Tiles = Readonly<Record<string, TileData>>

/** Whether the terrain ends at the tile's bottom edge (so what is drawn there is an edge, not more ground). */
const endsBelow = (set: AutotileSet, t: AutotileTile): boolean =>
  set.mode === 'corners' ? t.bits.sw !== t.bits.nw || t.bits.se !== t.bits.ne : t.center !== undefined && t.bits.s !== t.center

/** The set's tall bottom-edge tiles whose labelled top cell is not on the painted cell: they cover the row above. */
export function wallsDrawnUp(set: AutotileSet, tiles: Tiles): string[] {
  return set.tiles
    .filter((t) => endsBelow(set, t))
    .map((t) => tileKey(t.x, t.y))
    .filter((key) => {
      const drop = (sizeOf(tiles[key]).h - 1) * CELL
      return drop > 0 && (tiles[key].origin?.y ?? 0) < drop
    })
}

/** The tiles with those hung down: their top cell on the painted cell, the rest below it. */
export function hangWalls(tiles: Tiles, keys: readonly string[]): Record<string, TileData> {
  return keys.reduce<Record<string, TileData>>((acc, key) => {
    const at = parseTileKey(key)
    const data = acc[key]
    return at && data ? patchTileData(acc, at.x, at.y, { origin: { x: data.origin?.x ?? 0, y: (sizeOf(data).h - 1) * CELL } }) : acc
  }, { ...tiles })
}
