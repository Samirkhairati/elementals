// The two edges of the editor's cell format (docs/scenes-and-maps-plan.md phase 2): an open map keeps its TileMaps and
// StaticBodies in offset cells (shared/sceneCells.ts `withOffsetCells`), and everything written to project/maps goes back to
// map cells (`withMapCells`), so the files do not change; a TileMap moved off the map's first tile (or with tiles off the map)
// keeps its offsets and `cellAnchor` in the file, so nothing is lost. Both are idempotent and return the same map when nothing changes.

import type { MapData } from '@/types/editor'
import { withMapCells, withOffsetCells } from '../../../shared/sceneCells'

/** A map as the editor holds it: offset cells. */
export function toEditorMap(map: MapData): MapData {
  const nodes = withOffsetCells(map.nodes ?? [], map.width)
  return nodes === map.nodes ? map : { ...map, nodes }
}

/** A map as project/maps stores it: map cells, except for layers that moved or reach off the map (they keep their offsets). */
export function toDiskMap(map: MapData): MapData {
  if (!map.nodes) return map
  const nodes = withMapCells(map.nodes, map.width, map.height)
  return nodes === map.nodes ? map : { ...map, nodes }
}
