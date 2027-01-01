// Whether the ground at a place of the open map blocks, as far as the author painted it: the StaticBodies' tiles and closed
// shapes, and the tiles with a full collision. The marks of a climbable wall use it to say that one cannot get off there.

import { pointInShape } from '../../../shared/collisionShapes'
import { collisionShapeNodes } from '../../../shared/sceneTree'
import { tileKey } from '../../../shared/tileset'
import { gridCell, layerTileGrid } from './canvasExtent'
import type { SceneIndex } from './sceneIndex'
import { tilesetLook } from './tileDraw'

/** What is inside a bridge's node blocks on the bridge, not on the ground. */
const onBridge = (index: SceneIndex, id: string) => index.byId.get(id)?.ancestors.some((a) => a.type === 'entity' && a.components.Bridge !== undefined) ?? false

/** Whether the ground blocks at an anchor (the tile above it). `map` = its size in tiles. */
export function groundBlocks(index: SceneIndex, map: { width: number; height: number }, x: number, y: number): boolean {
  const at = y - 1
  if (x < 0 || at < 0 || x >= map.width * 32 || at >= map.height * 32) return true
  return index.layers.some((layer) => {
    if ((layer.type !== 'tile' && layer.type !== 'collision') || onBridge(index, layer.id)) return false
    if (layer.type === 'collision' && collisionShapeNodes(layer).some((s) => s.closed && pointInShape(s, x, at))) return true
    if (layer.type === 'tile' && layer.collisionEnabled === false) return false
    const grid = layerTileGrid(layer, map.width, map.height)
    const tile = gridCell(grid, Math.floor(x / grid.cell), Math.floor(at / grid.cell))
    if (!tile || layer.type === 'collision') return !!tile
    const data = tilesetLook(tile.tilesetId).tiles[tileKey(tile.x, tile.y)]
    return data?.collision === 'full' || data?.movement?.kind === 'ledge'
  })
}
