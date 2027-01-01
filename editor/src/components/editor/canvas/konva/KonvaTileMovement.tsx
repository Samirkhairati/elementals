import React from 'react'
import { Shape } from 'react-konva'
import type Konva from 'konva'
import type { MapData } from '@/types/editor'
import type { DrawLayer } from '@/lib/sceneIndex'
import { gridCell, layerTileGrid } from '@/lib/canvasExtent'
import { tilesetLook, useTilesetLooksVersion } from '@/lib/tileDraw'
import { drawMovementMark } from '@/lib/tileMovementMarks'
import { alternativeOf, tileDrawBox, tileKey } from '../../../../../../shared/tileset'
import { turnTileMovement } from '../../../../../../shared/tileMovement'

/** Tiles bigger than this many cells still show at the edge of the view. */
const REACH = 8
/** Below this zoom the marks would be specks. */
const MIN_SCALE = 0.35

/** View › Movement: which way the painted slopes, ledges and climbs go (only what is in view; nothing to click). */
export const KonvaTileMovement = React.memo(function KonvaTileMovement({ layers, activeMap }: { layers: readonly DrawLayer[]; activeMap: Pick<MapData, 'width' | 'height'> }) {
  useTilesetLooksVersion()
  const shown = layers.flatMap((l) => (l.kind === 'layer' && l.node.type === 'tile' && l.node.collisionEnabled !== false && Object.values(l.node.data ?? {}).some((t) => hasMovement(t.tilesetId)) ? [l.node] : []))
  if (shown.length === 0) return null
  return (
    <Shape
      listening={false}
      perfectDrawEnabled={false}
      sceneFunc={(context: Konva.Context, shape: Konva.Shape) => {
        const stage = shape.getStage()
        const scale = stage?.scaleX() ?? 1
        if (!stage || scale < MIN_SCALE) return
        const ctx = context._context as CanvasRenderingContext2D
        ctx.save()
        for (const layer of shown) {
          const grid = layerTileGrid(layer, activeMap.width, activeMap.height)
          const first = (offset: number, start: number) => Math.max(start, Math.floor(-offset / scale / grid.cell) - REACH)
          const last = (offset: number, size: number, start: number, count: number) => Math.min(start + count - 1, Math.ceil((size - offset) / scale / grid.cell) + REACH)
          for (let row = first(stage.y(), grid.row0); row <= last(stage.y(), stage.height(), grid.row0, grid.rows); row++) {
            for (let col = first(stage.x(), grid.col0); col <= last(stage.x(), stage.width(), grid.col0, grid.cols); col++) {
              const tile = gridCell(grid, col, row)
              if (!tile) continue
              const data = tilesetLook(tile.tilesetId).tiles[tileKey(tile.x, tile.y)]
              if (data?.movement) drawMovementMark(ctx, turnTileMovement(data.movement, alternativeOf(data, tile.alt)), tileDrawBox(data, col, row, grid.cell), 1.75 / Math.min(1.5, scale))
            }
          }
        }
        ctx.restore()
      }}
    />
  )
})

/** Whether some tile of a tileset has a movement (kept per tile table: asked for every painted cell). */
const known = new WeakMap<object, boolean>()
function hasMovement(tilesetId: string): boolean {
  const { tiles } = tilesetLook(tilesetId)
  let has = known.get(tiles)
  if (has === undefined) known.set(tiles, (has = Object.values(tiles).some((d) => !!d.movement)))
  return has
}
