// The move handle of the active StaticBody (a `collision` node) with the Move tool: a round grip at the middle of
// everything on it. Dragging it moves all its shapes and painted tiles together (a dashed box shows where they go). With
// painted tiles, or with the magnet on, the move goes by whole tiles so the tiles stay on the grid.

import React, { useState } from 'react'
import { Group, Rect, Shape } from 'react-konva'
import { collisionBounds } from '../../../../../../shared/collisionLayers'
import { collisionLayerLike, type CollisionLayerNode } from '../../../../../../shared/sceneTree'
import { redrawStage, setStageCursor } from '../canvasUtils'
import { GRABBING_CURSOR, MOVE_CURSOR } from '@/lib/toolCursors'
import { ANCHOR_COLORS, ANCHOR_RADIUS, drawAnchor, drawLabel } from './entityDraw'

interface KonvaBodyAnchorProps {
  layer: CollisionLayerNode | null
  mapWidth: number
  snapToGrid: boolean
  locked: boolean
  /** Colour of the box and grip (red for a StaticBody). */
  color?: string
  move: (id: string, dx: number, dy: number) => void
}

export const KonvaBodyAnchor = React.memo(function KonvaBodyAnchor({ layer, mapWidth, snapToGrid, locked, color = ANCHOR_COLORS.body, move }: KonvaBodyAnchorProps) {
  const [shift, setShift] = useState<{ dx: number; dy: number } | null>(null)
  if (!layer) return null
  const box = collisionBounds(collisionLayerLike(layer), mapWidth)
  if (!box) return null
  const cx = (box.left + box.right) / 2
  const cy = (box.top + box.bottom) / 2
  const byTiles = snapToGrid || Object.keys(layer.data ?? {}).length > 0
  const snap = (d: number) => (byTiles ? Math.round(d / 32) * 32 : Math.round(d))
  const dx = shift?.dx ?? 0
  const dy = shift?.dy ?? 0
  return (
    <Group>
      {shift && (
        <Rect
          listening={false}
          x={box.left + dx}
          y={box.top + dy}
          width={box.right - box.left}
          height={box.bottom - box.top}
          stroke={color}
          strokeWidth={1.5}
          strokeScaleEnabled={false}
          dash={[6, 4]}
          fill={`${color}22`}
        />
      )}
      <Group
        x={cx}
        y={cy}
        draggable={!locked}
        onDragStart={(e) => {
          e.cancelBubble = true
          setStageCursor(e.target.getStage(), GRABBING_CURSOR)
        }}
        onDragMove={(e) => {
          e.cancelBubble = true
          const d = { dx: snap(e.target.x() - cx), dy: snap(e.target.y() - cy) }
          e.target.position({ x: cx + d.dx, y: cy + d.dy })
          setShift(d)
          redrawStage(e.target.getStage())
        }}
        onDragEnd={(e) => {
          e.cancelBubble = true
          const d = { dx: snap(e.target.x() - cx), dy: snap(e.target.y() - cy) }
          e.target.position({ x: cx, y: cy })
          setShift(null)
          setStageCursor(e.target.getStage(), MOVE_CURSOR)
          if (d.dx !== 0 || d.dy !== 0) move(layer.id, d.dx, d.dy)
        }}
        onMouseEnter={(e) => setStageCursor(e.target.getStage(), locked ? 'not-allowed' : MOVE_CURSOR)}
        onMouseLeave={(e) => setStageCursor(e.target.getStage(), '')}
        onMouseDown={(e) => {
          if (e.evt.button === 0) e.cancelBubble = true
        }}
      >
        <Shape
          name="body-anchor"
          perfectDrawEnabled={false}
          sceneFunc={(context, shape) => {
            const ctx = context._context as CanvasRenderingContext2D
            const s = shape.getStage()?.scaleX() || 1
            drawAnchor(ctx, 0, 0, s, { color, glyph: 'move' })
            drawLabel(ctx, layer.name, 0, -(ANCHOR_RADIUS + 6) / s, s, 'selected')
          }}
          hitFunc={(context, shape) => {
            const s = shape.getStage()?.scaleX() || 1
            context.beginPath()
            context.arc(0, 0, (ANCHOR_RADIUS + 4) / s, 0, Math.PI * 2)
            context.closePath()
            context.fillStrokeShape(shape)
          }}
          fill="#000"
        />
      </Group>
    </Group>
  )
})
