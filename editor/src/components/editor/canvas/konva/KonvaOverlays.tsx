import React from 'react'
import { Group, Rect, Shape } from 'react-konva'
import { ActiveTool, TileSelection, Pos, MapData } from '@/types/editor'
import { getBoundingBox } from '../canvasUtils'
import { cellsOnLine } from '@/lib/paintOps'
import { isDefaultGrid } from '@/lib/grid'
import { drawGridLines } from '@/lib/gridLines'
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
  /** The brush marks an area cell by cell (a Scatter node): it needs no picked tiles. */
  marksArea?: boolean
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
  marksArea = false,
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
          const ratio = context.getCanvas().getPixelRatio()
          drawGridLines(ctx, { x0: view.x, y0: view.y, x1: view.x + view.w, y1: view.y + view.h, stepX: 32 }, { color: GRID_OUTSIDE, ratio })
          const over = { x0: Math.max(0, view.x), y0: Math.max(0, view.y), x1: Math.min(mapWidthPx, view.x + view.w), y1: Math.min(mapHeightPx, view.y + view.h) }
          if (over.x1 <= over.x0 || over.y1 <= over.y0) return
          // The active TileMap's finer cells, fainter than the tiles they divide.
          if (cellSize < 32 && scale * cellSize >= 4) drawGridLines(ctx, { ...over, stepX: cellSize }, { color: GRID_CELLS, ratio })
          // Over the map a dark line with a light one beside it: the light one shows on the empty dark map, the dark one on art.
          drawGridLines(ctx, { ...over, stepX: 32 }, { color: cellSize < 32 ? GRID_DARK_OVER_CELLS : GRID_DARK, ratio, before: true })
          drawGridLines(ctx, { ...over, stepX: 32 }, { color: GRID_LIGHT, ratio })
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
            const stage = shape.getStage()
            const view = stageViewRect(stage)
            if (!view) return
            const { sizeX, sizeY, offsetX, offsetY } = pictureGrid
            if ((stage?.scaleX() || 1) * Math.min(sizeX, sizeY) < 4) return
            drawGridLines(
              ctx,
              { x0: view.x, y0: view.y, x1: view.x + view.w, y1: view.y + view.h, stepX: sizeX, stepY: sizeY, offsetX, offsetY },
              { color: 'rgba(250, 204, 21, 0.55)', ratio: context.getCanvas().getPixelRatio(), dash: [4, 3] }
            )
          }}
        />
      )}

      {/* Brush / eraser hover highlight */}
      {paintingEnabled && !canvasCopyStart && ((activeTool === 'brush' && (marksArea || tileSelection)) || activeTool === 'eraser') && (
        <HoverCell cell={cellSize} store={canvasHoverStore} eraser={activeTool === 'eraser'} width={marksArea || activeTool === 'eraser' ? 1 : tileSelection!.width} height={marksArea || activeTool === 'eraser' ? 1 : tileSelection!.height} />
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
