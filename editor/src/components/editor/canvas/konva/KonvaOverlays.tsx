import React from 'react'
import { Group, Rect, Shape } from 'react-konva'
import { ActiveTool, TileSelection, Pos, MapData } from '@/types/editor'
import { getBoundingBox } from '../canvasUtils'
import { cellsOnLine } from '@/lib/paintOps'
import { isDefaultGrid } from '@/lib/grid'
import { stageViewRect } from './KonvaTilemapLayer'
import { useGridStore } from '@/store/gridStore'
import { useValueStore, type ValueStore } from '@/lib/valueStore'

/** The tile grid's lines: faint around the map, a dark and a light one side by side over it. */
const GRID_OUTSIDE = 'rgba(255, 255, 255, 0.07)'
const GRID_DARK = 'rgba(0, 0, 0, 0.32)'
const GRID_LIGHT = 'rgba(255, 255, 255, 0.17)'
/** The finer cells of a TileMap with 16 or 8 px cells, and the darker tile lines over them. */
const GRID_CELLS = 'rgba(56, 189, 248, 0.28)'
const GRID_DARK_OVER_CELLS = 'rgba(0, 0, 0, 0.45)'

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
  /** The size of the active layer's cells in pixels: what the tools count in, drawn as finer lines when smaller than a tile. */
  cellSize?: number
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
  cellSize = 32,
  paintingEnabled = true,
}: KonvaOverlaysProps) {
  const copyBox = getBoundingBox(canvasCopyStart, canvasCopyCurrent)
  const rectBox = !copyBox && activeTool === 'rectangle' ? getBoundingBox(rectStart, rectCurrent) : null
  const lineCells = !copyBox && activeTool === 'line' && rectStart && rectCurrent ? cellsOnLine(rectStart.x, rectStart.y, rectCurrent.x, rectCurrent.y) : null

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
          // The canvas has no edge (docs/scenes-and-maps-plan.md phase 3): the grid covers what is in view, faint outside the
          // map's bounds and darker over them; too dense to read when zoomed far out, so it is left out then.
          const ctx = context._context as CanvasRenderingContext2D
          const view = stageViewRect(shape.getStage())
          if (!view) return
          const scale = view.w > 0 ? (shape.getStage()?.width() ?? 0) / view.w : 1
          if (scale * 32 < 4) return
          // One screen pixel wide at every zoom: a line of one map pixel fades away when zoomed out.
          const px = 1 / scale
          const lines = (x0: number, y0: number, x1: number, y1: number, shift: number, step = 32) => {
            ctx.beginPath()
            for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
              ctx.moveTo(x + shift, y0)
              ctx.lineTo(x + shift, y1)
            }
            for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
              ctx.moveTo(x0, y + shift)
              ctx.lineTo(x1, y + shift)
            }
            ctx.stroke()
          }
          ctx.lineWidth = px
          ctx.strokeStyle = GRID_OUTSIDE
          lines(Math.floor(view.x / 32) * 32, Math.floor(view.y / 32) * 32, view.x + view.w, view.y + view.h, px / 2)
          const x0 = Math.max(0, view.x)
          const y0 = Math.max(0, view.y)
          const x1 = Math.min(mapWidthPx, view.x + view.w)
          const y1 = Math.min(mapHeightPx, view.y + view.h)
          if (x1 <= x0 || y1 <= y0) return
          // The active TileMap's finer cells, fainter than the tiles they divide.
          if (cellSize < 32 && scale * cellSize >= 4) {
            ctx.strokeStyle = GRID_CELLS
            lines(x0, y0, x1, y1, px / 2, cellSize)
          }
          // Over the map a dark line with a light one beside it: the light one shows on the empty dark map, the dark one on art.
          ctx.strokeStyle = cellSize < 32 ? GRID_DARK_OVER_CELLS : GRID_DARK
          lines(x0, y0, x1, y1, -px / 2)
          ctx.strokeStyle = GRID_LIGHT
          lines(x0, y0, x1, y1, px / 2)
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
            const view = stageViewRect(stage)
            if (!view) return
            const left = view.x
            const right = view.x + view.w
            const top = view.y
            const bottom = view.y + view.h
            const { sizeX, sizeY, offsetX, offsetY } = pictureGrid
            if ((stage?.scaleX() || 1) * Math.min(sizeX, sizeY) < 4) return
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
        <HoverCell cell={cellSize} store={canvasHoverStore} eraser={activeTool === 'eraser'} width={activeTool === 'eraser' ? 1 : tileSelection!.width} height={activeTool === 'eraser' ? 1 : tileSelection!.height} />
      )}

      {/* Canvas copy selection box */}
      {copyBox && (
        <Rect
          x={copyBox.minX * cellSize}
          y={copyBox.minY * cellSize}
          width={copyBox.width * cellSize}
          height={copyBox.height * cellSize}
          fill="rgba(59, 130, 246, 0.3)"
          stroke="#3b82f6"
          strokeWidth={2}
          listening={false}
        />
      )}

      {/* Rectangle fill tool preview box */}
      {rectBox && (
        <Rect
          x={rectBox.minX * cellSize}
          y={rectBox.minY * cellSize}
          width={rectBox.width * cellSize}
          height={rectBox.height * cellSize}
          fill="rgba(34, 197, 94, 0.3)"
          stroke="#22c55e"
          strokeWidth={2}
          listening={false}
        />
      )}
      {/* Line tool preview: the cells it will paint */}
      {lineCells?.map((c) => (
        <Rect key={`${c.x},${c.y}`} x={c.x * cellSize} y={c.y * cellSize} width={cellSize} height={cellSize} fill="rgba(34, 197, 94, 0.3)" stroke="#22c55e" strokeWidth={1} listening={false} />
      ))}
    </Group>
  )
})

/** The brush or eraser highlight under the pointer. */
function HoverCell({ cell, store, eraser, width, height }: { cell: number; store: ValueStore<Pos | null>; eraser: boolean; width: number; height: number }) {
  const hover = useValueStore(store)
  if (!hover) return null
  return (
    <Rect
      x={hover.x * cell}
      y={hover.y * cell}
      width={width * cell}
      height={height * cell}
      fill={eraser ? 'rgba(239, 68, 68, 0.2)' : 'rgba(250, 204, 21, 0.2)'}
      stroke={eraser ? '#ef4444' : '#facc15'}
      strokeWidth={1}
      listening={false}
    />
  )
}
