// The plugin nodes on the canvas (`pluginNode`: a plugin's node type, such as Ambience's Fireflies): a dashed box in the
// type's accent with its name, bottom-centred on the node's anchor. A click picks one; the picked one drags with Move
// (snapped to the tile anchor with the magnet on). A node of an off plugin draws dim. The boxes come from `pluginNodeBoxes`.

import React from 'react'
import { Group, Shape } from 'react-konva'
import type { SceneIndex } from '@/lib/sceneIndex'
import { pluginNodeBoxes } from '@/lib/pluginNodeView'
import { snapEntityAnchor } from '@/lib/entitySnap'
import { redrawStage, setStageCursor } from '../canvasUtils'
import { GRABBING_CURSOR, MOVE_CURSOR } from '@/lib/toolCursors'
import { drawAnchorCross, drawLabel } from './entityDraw'

interface KonvaPluginNodesProps {
  index: SceneIndex
  enabledPlugins?: readonly string[]
  activeId: string | null | undefined
  select: (id: string) => void
  moveNode: (id: string, x: number, y: number, carry: boolean) => void
  snapToGrid: boolean
  /** While something is being placed the boxes only draw. */
  placing: boolean
}

export const KonvaPluginNodes = React.memo(function KonvaPluginNodes({ index, enabledPlugins, activeId, select, moveNode, snapToGrid, placing }: KonvaPluginNodesProps) {
  const boxes = pluginNodeBoxes(index, enabledPlugins)
  if (boxes.length === 0) return null
  return (
    <>
      {boxes.map((box) => {
        const { node } = box
        const active = node.id === activeId
        const rect = { x: -box.width / 2, y: -box.height, width: box.width, height: box.height }
        const snap = (px: number, py: number) => snapEntityAnchor({ x: rect.x, y: rect.y, w: rect.width, h: rect.height }, px, py, snapToGrid)
        return (
          <Group
            key={node.id}
            x={node.x}
            y={node.y}
            listening={!placing}
            draggable={active && !box.locked}
            onMouseDown={(e) => {
              if (e.evt.button !== 0) return
              e.cancelBubble = true
              if (!active) select(node.id)
            }}
            onMouseEnter={(e) => setStageCursor(e.target.getStage(), box.locked ? 'not-allowed' : MOVE_CURSOR)}
            onMouseLeave={(e) => setStageCursor(e.target.getStage(), '')}
            onDragStart={(e) => {
              e.cancelBubble = true
              setStageCursor(e.target.getStage(), GRABBING_CURSOR)
            }}
            onDragMove={(e) => {
              e.cancelBubble = true
              e.target.position(snap(e.target.x(), e.target.y()))
              redrawStage(e.target.getStage())
            }}
            onDragEnd={(e) => {
              e.cancelBubble = true
              const p = snap(e.target.x(), e.target.y())
              e.target.position(p)
              setStageCursor(e.target.getStage(), MOVE_CURSOR)
              if (p.x !== node.x || p.y !== node.y) moveNode(node.id, p.x, p.y, true)
            }}
          >
            <Shape
              name="plugin-node"
              perfectDrawEnabled={false}
              sceneFunc={(context, shape) => {
                const ctx = context._context as CanvasRenderingContext2D
                const s = shape.getStage()?.scaleX() || 1
                ctx.save()
                ctx.globalAlpha = box.enabled ? 1 : 0.45
                ctx.fillStyle = box.accent + (active ? '33' : '1f')
                ctx.fillRect(rect.x, rect.y, rect.width, rect.height)
                ctx.strokeStyle = box.accent
                ctx.lineWidth = (active ? 2 : 1) / s
                ctx.setLineDash([6 / s, 4 / s])
                ctx.strokeRect(rect.x, rect.y, rect.width, rect.height)
                ctx.setLineDash([])
                ctx.restore()
                drawAnchorCross(ctx, 0, 0, s, active)
                drawLabel(ctx, box.enabled ? box.label : `${box.label} (off)`, 0, rect.y, s, active ? 'selected' : 'plain')
              }}
              hitFunc={(context, shape) => {
                context.beginPath()
                context.rect(rect.x, rect.y, rect.width, rect.height)
                context.closePath()
                context.fillStrokeShape(shape)
              }}
              fill="#000"
            />
          </Group>
        )
      })}
    </>
  )
})
