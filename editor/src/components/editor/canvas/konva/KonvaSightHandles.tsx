import React, { useRef, useState } from 'react'
import { Group, Shape } from 'react-konva'
import type Konva from 'konva'
import type { EntityData } from '@/types/editor'
import type { Facing, SightProps } from '../../../../../../shared/engine/types'
import { isFacing } from '../../../../../../shared/engine/constants'
import { normalizeSight } from '../../../../../../shared/engine/sight'
import { SIGHT_HANDLES, dragSightHandle, sightHandlePoints, sightHandleWay, sightPatchChanges, withSightPatch, type SightHandle } from '@/lib/sightHandles'
import { sightHandleCursor } from '@/lib/toolCursors'
import { pickHandle, useNudge, usePickedHandle } from '@/lib/nudgeTarget'
import { setStageCursor } from '../canvasUtils'
import { drawSightRange } from './entityDraw'

const HANDLE_STROKE = '#facc15'
/** The handle clicked last: the arrow keys move it (lib/nudgeTarget.ts). */
const PICKED = '#38bdf8'
/** Handle size on screen, whatever the zoom (px); the grab area is a little bigger. */
const HANDLE_PX = 9
const HANDLE_HIT_PX = 16
/** The width handle stays this far (map px) from the eye, so a beam with no width does not hide it behind the eye. */
const MIN_GAP = 10

/** A square (a circle for the eye) drawn at the same screen size at any zoom. */
const shapeOf = (handle: SightHandle, px: number) => (context: Konva.Context, shape: Konva.Shape) => {
  const half = px / 2 / (shape.getStage()?.scaleX() || 1)
  context.beginPath()
  if (handle === 'eye') context.arc(0, 0, half, 0, Math.PI * 2)
  else context.rect(-half, -half, half * 2, half * 2)
  context.closePath()
  context.fillStrokeShape(shape)
}
const DRAW = Object.fromEntries(SIGHT_HANDLES.map((h) => [h, shapeOf(h, HANDLE_PX)])) as Record<SightHandle, ReturnType<typeof shapeOf>>
const HIT = Object.fromEntries(SIGHT_HANDLES.map((h) => [h, shapeOf(h, HANDLE_HIT_PX)])) as Record<SightHandle, ReturnType<typeof shapeOf>>

/**
 * The Sight of the selected node, editable on the map: handles on its front polygon, the middle of the far edge (range),
 * a far corner (spread), a near corner (width) and the eye (offset). While one is dragged the new shape is drawn live;
 * letting go applies the change as one step (`onChange` = `updateComponentProps(id, 'Sight', patch)`). Range and width snap
 * to half a tile and the eye to 4 px while the magnet is on.
 */
export function KonvaSightHandles({
  entity,
  snapToGrid,
  onChange,
}: {
  entity: EntityData | null
  snapToGrid: boolean
  onChange: (entityId: string, patch: Partial<SightProps>) => void
}) {
  const [draft, setDraft] = useState<Partial<SightProps> | null>(null)
  const last = useRef<Partial<SightProps> | null>(null)
  const start = useRef<SightProps | null>(null)

  const picked = usePickedHandle()
  const pickedPart = SIGHT_HANDLES.find((h) => entity && picked === `sight:${entity.id}:${h}`)
  useNudge(pickedPart ? picked : null, (dx, dy) => {
    if (!entity?.components.Sight || !pickedPart) return
    const now = normalizeSight(entity.components.Sight)
    const look = sightHandleWay(now, isFacing(entity.components.Sprite?.facing) ? (entity.components.Sprite?.facing as Facing) : 'down')
    const at = sightHandlePoints(now, entity, look)[pickedPart]
    const patch = at ? dragSightHandle(pickedPart, now, entity, look, { x: at.x + dx, y: at.y + dy }, false) : {}
    if (sightPatchChanges(now, patch)) onChange(entity.id, patch)
  })

  if (!entity?.components.Sight) return null
  const committed = normalizeSight(entity.components.Sight)
  const props = draft ? withSightPatch(committed, draft) : committed
  const anchor = { x: entity.x, y: entity.y }
  const facing: Facing = isFacing(entity.components.Sprite?.facing) ? (entity.components.Sprite?.facing as Facing) : 'down'
  const way = sightHandleWay(committed, facing)

  const places = sightHandlePoints(props, anchor, sightHandleWay(props, facing), MIN_GAP)

  const follow = (handle: SightHandle, e: Konva.KonvaEventObject<DragEvent>) => {
    e.cancelBubble = true
    const from = start.current ?? committed
    const patch = dragSightHandle(handle, from, anchor, way, { x: e.target.x(), y: e.target.y() }, snapToGrid)
    last.current = patch
    setDraft(patch)
    // the handle sits on the shape, not wherever the mouse is
    const next = withSightPatch(from, patch)
    const at = sightHandlePoints(next, anchor, sightHandleWay(next, facing), MIN_GAP)[handle]
    if (at) e.target.position(at)
  }

  return (
    <Group name="sight-handles">
      {draft && (
        <Shape
          name="sight-preview"
          listening={false}
          sceneFunc={(context, shape) => {
            const ctx = context._context as CanvasRenderingContext2D
            drawSightRange(ctx, props, anchor.x, anchor.y, facing, shape.getStage()?.scaleX() || 1)
          }}
        />
      )}
      {SIGHT_HANDLES.map((handle) => {
        const at = places[handle]
        if (!at) return null
        return (
          <Shape
            key={handle}
            name={`sight-handle-${handle}`}
            x={at.x}
            y={at.y}
            draggable
            fill={handle === pickedPart ? PICKED : handle === 'eye' ? HANDLE_STROKE : '#ffffff'}
            stroke="rgba(15,23,42,0.9)"
            strokeWidth={1.5}
            strokeScaleEnabled={false}
            sceneFunc={DRAW[handle]}
            hitFunc={HIT[handle]}
            onMouseDown={(e) => {
              e.cancelBubble = true
              pickHandle(`sight:${entity.id}:${handle}`)
            }}
            onMouseEnter={(e) => setStageCursor(e.target.getStage(), sightHandleCursor(handle, way))}
            onMouseLeave={(e) => setStageCursor(e.target.getStage(), '')}
            onDragStart={(e) => {
              e.cancelBubble = true
              start.current = committed
              last.current = null
            }}
            onDragMove={(e) => follow(handle, e)}
            onDragEnd={(e) => {
              e.cancelBubble = true
              const from = start.current ?? committed
              const done = last.current
              start.current = null
              last.current = null
              setDraft(null)
              if (done && sightPatchChanges(from, done)) onChange(entity.id, done)
            }}
          />
        )
      })}
    </Group>
  )
}
