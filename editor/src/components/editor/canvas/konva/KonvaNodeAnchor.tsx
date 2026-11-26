// The anchor of the active plain Node (a `group`) on the canvas, like Godot's origin handle: a cross to grab and drag.
// Dragging moves the Node and everything inside it (shown moving while the drag lasts; Alt: only the anchor, the children
// stay where they are), snapped to
// the tile anchor with the magnet on. Entities draw their own anchors (KonvaEntities); sprites are moved by their handles.

import React from 'react'
import { Group, Shape } from 'react-konva'
import type { GroupNode } from '../../../../../../shared/sceneTree'
import { TILE_RECT_LOCAL } from '@/lib/entityVisuals'
import { snapEntityAnchor } from '@/lib/entitySnap'
import { redrawStage, setStageCursor } from '../canvasUtils'
import { GRABBING_CURSOR, MOVE_CURSOR } from '@/lib/toolCursors'
import { ANCHOR_RADIUS, drawAnchorCross, drawLabel } from './entityDraw'
import type { Visuals } from './KonvaEntities'

interface KonvaNodeAnchorProps {
  node: GroupNode | null
  snapToGrid: boolean
  locked: boolean
  moveNode: (id: string, x: number, y: number, carry: boolean) => void
  /** Shows what the Node holds moving with it while it is dragged (`null` = the drag is over, or only the anchor moves). */
  onCarry?: (id: string | null, dx: number, dy: number) => void
  /** The Move anchor tool: a drag moves only the anchor, as with Alt held. */
  anchorOnly?: boolean
  /** The shared drag state: while the Node is dragged by one of its sprites, its anchor is drawn moved along. */
  visuals?: React.MutableRefObject<Visuals>
}

export const KonvaNodeAnchor = React.memo(function KonvaNodeAnchor({ node, snapToGrid, locked, moveNode, onCarry, anchorOnly = false, visuals }: KonvaNodeAnchorProps) {
  if (!node) return null
  const x = node.x ?? 0
  const y = node.y ?? 0
  const snap = (px: number, py: number) => snapEntityAnchor(TILE_RECT_LOCAL, px, py, snapToGrid)
  return (
    <Group
      x={x}
      y={y}
      draggable={!locked}
      onDragStart={(e) => {
        e.cancelBubble = true
        setStageCursor(e.target.getStage(), GRABBING_CURSOR)
      }}
      onDragMove={(e) => {
        e.cancelBubble = true
        const p = snap(e.target.x(), e.target.y())
        e.target.position(p)
        onCarry?.(e.evt.altKey || anchorOnly ? null : node.id, p.x - x, p.y - y)
        redrawStage(e.target.getStage())
      }}
      onDragEnd={(e) => {
        e.cancelBubble = true
        const p = snap(e.target.x(), e.target.y())
        e.target.position(p)
        setStageCursor(e.target.getStage(), MOVE_CURSOR)
        onCarry?.(null, 0, 0)
        if (p.x !== x || p.y !== y) moveNode(node.id, p.x, p.y, !(e.evt.altKey || anchorOnly))
      }}
      onMouseEnter={(e) => setStageCursor(e.target.getStage(), locked ? 'not-allowed' : MOVE_CURSOR)}
      onMouseLeave={(e) => setStageCursor(e.target.getStage(), '')}
      onMouseDown={(e) => {
        if (e.evt.button === 0) e.cancelBubble = true
      }}
    >
      {/* the cross and the name; the grab area is a circle of about 10 screen px whatever the zoom */}
      <Shape
        name="node-anchor"
        perfectDrawEnabled={false}
        sceneFunc={(context, shape) => {
          const ctx = context._context as CanvasRenderingContext2D
          const s = shape.getStage()?.scaleX() || 1
          const carry = visuals?.current.carry
          const [dx, dy] = carry?.ids.has(node.id) ? [carry.dx, carry.dy] : [0, 0]
          drawAnchorCross(ctx, dx, dy, s, true)
          drawLabel(ctx, node.name, dx, dy - (ANCHOR_RADIUS + 6) / s, s, 'selected')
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
  )
})
