// The move handle of the active StaticBody (a `collision` node) with the Move tool: a round grip at the middle of
// everything on it. Dragging it moves all its shapes and painted tiles together (a dashed box shows where they go). With
// painted tiles, or with the magnet on, the move goes by whole tiles so the tiles stay on the grid.

import React, { useState } from 'react'
import { Group, Rect, Shape } from 'react-konva'
import { collisionBounds } from '../../../../../../shared/collisionLayers'
import { collisionLayerLike, type CollisionLayerNode } from '../../../../../../shared/sceneTree'
import { redrawStage, setStageCursor } from '../canvasUtils'
import { drawLabel } from './entityDraw'

interface KonvaBodyAnchorProps {
  layer: CollisionLayerNode | null
  mapWidth: number
  snapToGrid: boolean
  locked: boolean
  /** Colour of the box and grip (red for a StaticBody). */
  color?: string
  move: (id: string, dx: number, dy: number) => void
}

export const KonvaBodyAnchor = React.memo(function KonvaBodyAnchor({ layer, mapWidth, snapToGrid, locked, color = '#f87171', move }: KonvaBodyAnchorProps) {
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
          setStageCursor(e.target.getStage(), 'grabbing')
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
          setStageCursor(e.target.getStage(), 'move')
          if (d.dx !== 0 || d.dy !== 0) move(layer.id, d.dx, d.dy)
        }}
        onMouseEnter={(e) => setStageCursor(e.target.getStage(), locked ? 'not-allowed' : 'move')}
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
            const r = 9 / s
            ctx.save()
            ctx.beginPath()
            ctx.arc(0, 0, r, 0, Math.PI * 2)
            ctx.fillStyle = 'rgba(15, 15, 20, 0.85)'
            ctx.fill()
            ctx.lineWidth = 1.5 / s
            ctx.strokeStyle = color
            ctx.stroke()
            // four arrows: "moves the whole thing"
            const a = 5.5 / s
            const h = 2.2 / s
            ctx.beginPath()
            ctx.moveTo(-a, 0)
            ctx.lineTo(a, 0)
            ctx.moveTo(0, -a)
            ctx.lineTo(0, a)
            for (const [x, y, ux, uy] of [
              [a, 0, 1, 0],
              [-a, 0, -1, 0],
              [0, a, 0, 1],
              [0, -a, 0, -1],
            ]) {
              ctx.moveTo(x - ux * h + uy * h, y - uy * h + ux * h)
              ctx.lineTo(x, y)
              ctx.lineTo(x - ux * h - uy * h, y - uy * h - ux * h)
            }
            ctx.strokeStyle = '#fff'
            ctx.lineWidth = 1.25 / s
            ctx.stroke()
            ctx.restore()
            drawLabel(ctx, layer.name, 0, -13 / s, s, 'selected')
          }}
          hitFunc={(context, shape) => {
            const s = shape.getStage()?.scaleX() || 1
            context.beginPath()
            context.arc(0, 0, 11 / s, 0, Math.PI * 2)
            context.closePath()
            context.fillStrokeShape(shape)
          }}
          fill="#000"
        />
      </Group>
    </Group>
  )
})
