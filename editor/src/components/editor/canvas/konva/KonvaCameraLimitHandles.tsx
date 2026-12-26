import React, { useRef, useState } from 'react'
import { Group, Shape } from 'react-konva'
import type Konva from 'konva'
import type { EntityData } from '@/types/editor'
import type { CameraProps } from '../../../../../../shared/engine/types'
import { normalizeProps } from '../../../../../../shared/engine/components'
import { LIMIT_HANDLES, dragLimitHandle, limitBoxOf, limitHandleCursor, limitHandlePoints, limitPatch, type LimitBox, type LimitHandle } from '@/lib/cameraLimitHandles'
import { pickHandle, useNudge, usePickedHandle } from '@/lib/nudgeTarget'
import { setStageCursor } from '../canvasUtils'

const STROKE = 'rgba(56,189,248,0.95)'
/** The handle clicked last: the arrow keys move it by tiles (lib/nudgeTarget.ts). */
const PICKED = '#fbbf24'
const TILE = 32
/** Handle size on screen, whatever the zoom (px); the grab area is a little bigger. */
const HANDLE_PX = 9
const HANDLE_HIT_PX = 16

/** A square (a circle for the middle one) drawn at the same screen size at any zoom. */
const shapeOf = (handle: LimitHandle, px: number) => (context: Konva.Context, shape: Konva.Shape) => {
  const half = px / 2 / (shape.getStage()?.scaleX() || 1)
  context.beginPath()
  if (handle === 'move') context.arc(0, 0, half, 0, Math.PI * 2)
  else context.rect(-half, -half, half * 2, half * 2)
  context.closePath()
  context.fillStrokeShape(shape)
}
const DRAW = Object.fromEntries(LIMIT_HANDLES.map((h) => [h, shapeOf(h, HANDLE_PX)])) as Record<LimitHandle, ReturnType<typeof shapeOf>>
const HIT = Object.fromEntries(LIMIT_HANDLES.map((h) => [h, shapeOf(h, HANDLE_HIT_PX)])) as Record<LimitHandle, ReturnType<typeof shapeOf>>

/**
 * The limits of the selected node's Camera, editable on the map (lib/cameraLimitHandles.ts): corner and edge handles resize the
 * box, the round one in the middle moves it, all in whole tiles. A Camera limited to the map has its handles on the map's
 * edges; dragging one makes it a box. Letting go applies the change as one step (`onChange` = `updateComponentProps(id,
 * 'Camera', patch)`).
 */
export function KonvaCameraLimitHandles({
  entity,
  mapPx,
  onChange,
}: {
  entity: EntityData | null
  mapPx: { width: number; height: number }
  onChange: (entityId: string, patch: Partial<CameraProps>) => void
}) {
  const [draft, setDraft] = useState<LimitBox | null>(null)
  const start = useRef<LimitBox | null>(null)

  const picked = usePickedHandle()
  const pickedPart = LIMIT_HANDLES.find((h) => entity && picked === `camera:${entity.id}:${h}`)
  useNudge(pickedPart ? picked : null, (dx, dy) => {
    if (!entity?.components.Camera || !pickedPart) return
    const now = normalizeProps('Camera', entity.components.Camera) as CameraProps
    const from = limitBoxOf(now, mapPx)
    const at = limitHandlePoints(from)[pickedPart]
    const patch = limitPatch(now, dragLimitHandle(pickedPart, from, { x: at.x + Math.sign(dx) * TILE, y: at.y + Math.sign(dy) * TILE }))
    if (patch) onChange(entity.id, patch)
  })

  if (!entity?.components.Camera) return null
  const camera = normalizeProps('Camera', entity.components.Camera) as CameraProps
  const committed = limitBoxOf(camera, mapPx)
  const box = draft ?? committed
  const places = limitHandlePoints(box)

  return (
    <Group name="camera-limit-handles">
      {draft && (
        <Shape
          name="camera-limit-preview"
          listening={false}
          sceneFunc={(context, shape) => {
            const ctx = context._context as CanvasRenderingContext2D
            const s = shape.getStage()?.scaleX() || 1
            const { nw, se } = limitHandlePoints(draft)
            ctx.save()
            ctx.lineWidth = 2 / s
            ctx.setLineDash([6 / s, 4 / s])
            ctx.strokeStyle = STROKE
            ctx.fillStyle = 'rgba(56,189,248,0.08)'
            ctx.fillRect(nw.x, nw.y, se.x - nw.x, se.y - nw.y)
            ctx.strokeRect(nw.x, nw.y, se.x - nw.x, se.y - nw.y)
            ctx.setLineDash([])
            ctx.font = `${11 / s}px "JetBrains Mono", ui-monospace, monospace`
            ctx.fillStyle = '#e0f2fe'
            ctx.fillText(`${draft.limitW} × ${draft.limitH} tiles at (${draft.limitX}, ${draft.limitY})`, nw.x + 4 / s, nw.y - 6 / s)
            ctx.restore()
          }}
        />
      )}
      {LIMIT_HANDLES.map((handle) => (
        <Shape
          key={handle}
          name={`camera-limit-${handle}`}
          x={places[handle].x}
          y={places[handle].y}
          draggable
          fill={handle === pickedPart ? PICKED : handle === 'move' ? STROKE : '#ffffff'}
          stroke="rgba(15,23,42,0.9)"
          strokeWidth={1.5}
          strokeScaleEnabled={false}
          sceneFunc={DRAW[handle]}
          hitFunc={HIT[handle]}
          onMouseDown={(e) => {
            e.cancelBubble = true
            pickHandle(`camera:${entity.id}:${handle}`)
          }}
          onMouseEnter={(e) => setStageCursor(e.target.getStage(), limitHandleCursor(handle))}
          onMouseLeave={(e) => setStageCursor(e.target.getStage(), '')}
          onDragStart={(e) => {
            e.cancelBubble = true
            start.current = committed
          }}
          onDragMove={(e) => {
            e.cancelBubble = true
            const next = dragLimitHandle(handle, start.current ?? committed, { x: e.target.x(), y: e.target.y() })
            setDraft(next)
            // the handle sits on the box (on the grid), not wherever the mouse is
            e.target.position(limitHandlePoints(next)[handle])
          }}
          onDragEnd={(e) => {
            e.cancelBubble = true
            const done = draft ?? dragLimitHandle(handle, start.current ?? committed, { x: e.target.x(), y: e.target.y() })
            start.current = null
            setDraft(null)
            const patch = limitPatch(camera, done)
            if (patch) onChange(entity.id, patch)
          }}
        />
      ))}
    </Group>
  )
}
