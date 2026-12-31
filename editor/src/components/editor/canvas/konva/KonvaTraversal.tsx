import React from 'react'
import { Group, Shape } from 'react-konva'
import type Konva from 'konva'
import type { EntityData } from '@/types/editor'
import type { SceneIndex } from '@/lib/sceneIndex'
import { groundBlocks } from '@/lib/solidCells'
import { BADGE_RADIUS, badgeAt, drawBridge, drawClimbWall, nextEdge } from '@/lib/traversalMarks'
import { normalizeProps } from '../../../../../../shared/engine/components'
import { SIDES, traversalBox } from '../../../../../../shared/engine/traversal'
import type { BridgeProps, ClimbWallProps } from '../../../../../../shared/engine/types'
import { setStageCursor } from '../canvasUtils'
import { drawnAnchor, type Visuals } from './KonvaEntities'

/**
 * Climbable walls and bridges on the map: every one with View › Movement on, the selected one always and stronger. A selected
 * bridge has a badge on each edge (`editing` = it may be changed now): a click makes it an End, a Rail or a Drop in turn. Their
 * boxes are resized by KonvaEntityResize.
 */
export function KonvaTraversal({
  entities,
  index,
  map,
  shown,
  selectedId,
  editing,
  visuals,
  onChange,
}: {
  entities: readonly EntityData[]
  index: SceneIndex
  map: { width: number; height: number }
  shown: boolean
  selectedId: string | null
  editing: boolean
  visuals: React.RefObject<Visuals>
  onChange: (entityId: string, patch: Partial<BridgeProps>) => void
}) {
  const drawn = entities.filter((e) => (e.components.ClimbWall || e.components.Bridge) && (shown || e.id === selectedId))
  if (drawn.length === 0) return null
  const bridge = editing ? drawn.find((e) => e.id === selectedId && e.components.Bridge) : undefined
  return (
    <Group name="traversal">
      <Shape
        name="traversal-marks"
        listening={false}
        perfectDrawEnabled={false}
        sceneFunc={(context: Konva.Context, shape: Konva.Shape) => {
          const ctx = context._context as CanvasRenderingContext2D
          const scale = shape.getStage()?.scaleX() || 1
          for (const e of drawn) {
            const at = drawnAnchor(visuals.current, e.id, e.x, e.y)
            const strong = e.id === selectedId
            if (e.components.ClimbWall) {
              const props = normalizeProps('ClimbWall', e.components.ClimbWall) as ClimbWallProps
              drawClimbWall(ctx, traversalBox(props, at), props, scale, strong, (x, y) => groundBlocks(index, map, x, y))
            }
            if (e.components.Bridge) {
              const props = normalizeProps('Bridge', e.components.Bridge) as BridgeProps
              drawBridge(ctx, traversalBox(props, at), props, scale, strong)
            }
          }
        }}
      />
      {bridge && <EdgeBadges bridge={bridge} onChange={onChange} />}
    </Group>
  )
}

/** What is clicked of the badges drawBridge draws (at the same place at any zoom). */
function EdgeBadges({ bridge, onChange }: { bridge: EntityData; onChange: (entityId: string, patch: Partial<BridgeProps>) => void }) {
  const props = normalizeProps('Bridge', bridge.components.Bridge) as BridgeProps
  const box = traversalBox(props, bridge)
  return SIDES.map((side) => (
    <Shape
      key={side}
      name={`bridge-edge-${side}`}
      fill="#000"
      sceneFunc={() => {}}
      hitFunc={(context: Konva.Context, shape: Konva.Shape) => {
        const scale = shape.getStage()?.scaleX() || 1
        const at = badgeAt(box, side, scale)
        context.beginPath()
        context.arc(at.x, at.y, (BADGE_RADIUS + 3) / scale, 0, Math.PI * 2)
        context.closePath()
        context.fillStrokeShape(shape)
      }}
      onMouseDown={(e) => {
        e.cancelBubble = true
      }}
      onMouseEnter={(e) => setStageCursor(e.target.getStage(), 'pointer')}
      onMouseLeave={(e) => setStageCursor(e.target.getStage(), '')}
      onClick={(e) => {
        e.cancelBubble = true
        if (e.evt.button === 0) onChange(bridge.id, { [side]: nextEdge(props[side]) })
      }}
    />
  ))
}
