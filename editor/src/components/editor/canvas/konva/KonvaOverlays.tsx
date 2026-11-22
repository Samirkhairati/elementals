import React from 'react'
import { Group, Rect, Shape } from 'react-konva'
import { ActiveTool, TileSelection, Pos, MapData } from '@/types/editor'
import { getBoundingBox } from '../canvasUtils'
import { isDefaultGrid } from '@/lib/grid'
import { useGridStore } from '@/store/gridStore'
import { useValueStore, type ValueStore } from '@/lib/valueStore'

interface KonvaOverlaysProps {
  activeMap: MapData
  activeTool: ActiveTool
  tileSelection: TileSelection | null
  /** The hovered cell (a store: it changes on almost every mouse move, only the highlight reads it). */
  canvasHoverStore: ValueStore<Pos | null>
  canvasCopyStart: Pos | null
  canvasCopyCurrent: Pos | null
  rectStart: Pos | null
  rectCurrent: Pos | null
  showGrid?: boolean
  /** False on image layers: tiles are not painted there, so no brush / eraser highlight. */
  paintingEnabled?: boolean
}

export const KonvaOverlays = React.memo(function KonvaOverlays({
  activeMap,
  activeTool,
  tileSelection,
  canvasHoverStore,
  canvasCopyStart,
  canvasCopyCurrent,
  rectStart,
  rectCurrent,
  showGrid = true,
  paintingEnabled = true,
}: KonvaOverlaysProps) {
  const copyBox = getBoundingBox(canvasCopyStart, canvasCopyCurrent)
  const rectBox = !copyBox && activeTool === 'rectangle' ? getBoundingBox(rectStart, rectCurrent) : null

  const pictureGrid = useGridStore((s) => s.grid)
  const mapWidthPx = activeMap.width * 32
  const mapHeightPx = activeMap.height * 32

  return (
    <Group listening={false}>
      {/* 32px Grid Overlay */}
      {showGrid && (
        <Shape
          listening={false}
          perfectDrawEnabled={false}
          shadowForStrokeEnabled={false}
        sceneFunc={(context, shape) => {
          const ctx = context._context as CanvasRenderingContext2D
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.2)'
          ctx.lineWidth = 1
          ctx.beginPath()

          const stage = shape.getStage()
          let startX = 0
          let endX = mapWidthPx
          let startY = 0
          let endY = mapHeightPx

          if (stage) {
            const scale = stage.scaleX() || 1
            const stageX = stage.x()
            const stageY = stage.y()
            const viewW = stage.width()
            const viewH = stage.height()

            startX = Math.max(0, Math.floor((-stageX / scale) / 32) * 32)
            endX = Math.min(mapWidthPx, Math.ceil(((-stageX + viewW) / scale) / 32) * 32)
            startY = Math.max(0, Math.floor((-stageY / scale) / 32) * 32)
            endY = Math.min(mapHeightPx, Math.ceil(((-stageY + viewH) / scale) / 32) * 32)
          }

          // Vertical grid lines
          for (let x = startX; x <= endX; x += 32) {
            ctx.moveTo(x + 0.5, startY)
            ctx.lineTo(x + 0.5, endY)
          }

          // Horizontal grid lines
          for (let y = startY; y <= endY; y += 32) {
            ctx.moveTo(startX, y + 0.5)
            ctx.lineTo(endX, y + 0.5)
          }

          ctx.stroke()
        }}
      />
      )}

      {/* The picture grid, when it is not the tile grid: pictures snap to these lines (right-click the grid snapping button). */}
      {showGrid && !isDefaultGrid(pictureGrid) && (
        <Shape
          listening={false}
          perfectDrawEnabled={false}
          shadowForStrokeEnabled={false}
          sceneFunc={(context, shape) => {
            const ctx = context._context as CanvasRenderingContext2D
            ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)'
            ctx.lineWidth = 1
            ctx.setLineDash([4, 3])
            ctx.beginPath()
            const stage = shape.getStage()
            let left = 0
            let right = mapWidthPx
            let top = 0
            let bottom = mapHeightPx
            if (stage) {
              const scale = stage.scaleX() || 1
              left = Math.max(0, -stage.x() / scale)
              right = Math.min(mapWidthPx, (-stage.x() + stage.width()) / scale)
              top = Math.max(0, -stage.y() / scale)
              bottom = Math.min(mapHeightPx, (-stage.y() + stage.height()) / scale)
            }
            const { sizeX, sizeY, offsetX, offsetY } = pictureGrid
            for (let x = Math.ceil((left - offsetX) / sizeX) * sizeX + offsetX; x <= right; x += sizeX) {
              ctx.moveTo(x + 0.5, top)
              ctx.lineTo(x + 0.5, bottom)
            }
            for (let y = Math.ceil((top - offsetY) / sizeY) * sizeY + offsetY; y <= bottom; y += sizeY) {
              ctx.moveTo(left, y + 0.5)
              ctx.lineTo(right, y + 0.5)
            }
            ctx.stroke()
            ctx.setLineDash([])
          }}
        />
      )}

      {/* Brush / eraser hover highlight */}
      {paintingEnabled && !canvasCopyStart && ((activeTool === 'brush' && tileSelection) || activeTool === 'eraser') && (
        <HoverCell store={canvasHoverStore} eraser={activeTool === 'eraser'} width={activeTool === 'eraser' ? 1 : tileSelection!.width} height={activeTool === 'eraser' ? 1 : tileSelection!.height} />
      )}

      {/* Canvas copy selection box */}
      {copyBox && (
        <Rect
          x={copyBox.minX * 32}
          y={copyBox.minY * 32}
          width={copyBox.width * 32}
          height={copyBox.height * 32}
          fill="rgba(59, 130, 246, 0.3)"
          stroke="#3b82f6"
          strokeWidth={2}
          listening={false}
        />
      )}

      {/* Rectangle fill tool preview box */}
      {rectBox && (
        <Rect
          x={rectBox.minX * 32}
          y={rectBox.minY * 32}
          width={rectBox.width * 32}
          height={rectBox.height * 32}
          fill="rgba(34, 197, 94, 0.3)"
          stroke="#22c55e"
          strokeWidth={2}
          listening={false}
        />
      )}
    </Group>
  )
})

/** The brush or eraser highlight under the pointer. */
function HoverCell({ store, eraser, width, height }: { store: ValueStore<Pos | null>; eraser: boolean; width: number; height: number }) {
  const hover = useValueStore(store)
  if (!hover) return null
  return (
    <Rect
      x={hover.x * 32}
      y={hover.y * 32}
      width={width * 32}
      height={height * 32}
      fill={eraser ? 'rgba(239, 68, 68, 0.2)' : 'rgba(250, 204, 21, 0.2)'}
      stroke={eraser ? '#ef4444' : '#facc15'}
      strokeWidth={1}
      listening={false}
    />
  )
}
