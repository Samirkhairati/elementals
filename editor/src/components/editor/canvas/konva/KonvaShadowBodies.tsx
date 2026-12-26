import React, { useEffect, useState } from 'react'
import { Group, Shape } from 'react-konva'
import type { EntityData } from '@/types/editor'
import type { ShadowBodyProps } from '../../../../../../shared/engine/types'
import { normalizeProps } from '../../../../../../shared/engine/components'
import { shadowBox, shadowOval, type ShadowBox, type ShadowOval } from '../../../../../../shared/engine/shadowBody'
import { FOOT_HANDLE_PX, SHADOW_BODY_HANDLES, dragShadowBodyHandle, shadowBodyHandleCursor, shadowBodyHandlePoints, shadowBodyPatchChanges, type ShadowBodyHandle } from '@/lib/shadowBodyHandles'
import { setLightDraft } from '@/lib/look/mapLight'
import { useNudge, usePickedHandle } from '@/lib/nudgeTarget'
import { drawnAnchor, type Visuals } from './KonvaEntities'
import { KonvaHandles } from './KonvaHandles'

const STROKE = '#fbbf24'

/** The line the outline of the selected node's sprites stands on. */
function drawFoot(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number) {
  ctx.save()
  ctx.lineWidth = 1.5 / scale
  ctx.strokeStyle = STROKE
  ctx.setLineDash([5 / scale, 3 / scale])
  ctx.beginPath()
  ctx.moveTo(x - FOOT_HANDLE_PX, y)
  ctx.lineTo(x + FOOT_HANDLE_PX, y)
  ctx.stroke()
  ctx.restore()
}

function drawOval(ctx: CanvasRenderingContext2D, o: ShadowOval, scale: number) {
  ctx.save()
  ctx.lineWidth = 1.5 / scale
  ctx.strokeStyle = STROKE
  ctx.beginPath()
  ctx.ellipse(o.x, o.y, o.rx, o.ry, 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

/** The selected body: its wall and its roof as they are on the picture. */
function drawBody(ctx: CanvasRenderingContext2D, b: ShadowBox, scale: number) {
  const top = b.front - b.height
  const w = b.right - b.left
  const far = b.back - b.height
  ctx.save()
  ctx.lineWidth = 1.5 / scale
  ctx.strokeStyle = STROKE
  ctx.fillStyle = 'rgba(251,191,36,0.16)'
  ctx.fillRect(b.left, top, w, b.height)
  ctx.strokeRect(b.left, top, w, b.height)
  ctx.setLineDash([5 / scale, 3 / scale])
  ctx.fillStyle = 'rgba(251,191,36,0.08)'
  if (b.rise > 0) {
    const ridge = (b.back + b.front) / 2 - b.height - b.rise
    ctx.fillRect(b.left, ridge, w, top - ridge)
    ctx.strokeRect(b.left, ridge, w, top - ridge)
    if (far < ridge) ctx.strokeRect(b.left, far, w, ridge - far)
  } else {
    ctx.fillRect(b.left, far, w, top - far)
    ctx.strokeRect(b.left, far, w, top - far)
  }
  ctx.restore()
}

/**
 * The Shadow Body of the selected node with its handles (lib/shadowBodyHandles.ts): the top of the wall = height, the far edge of
 * the roof = depth, the ridge = rise, the sides = width, the round one moves the foot. Its shadow, like every other, is drawn with the
 * map's light (lib/look/mapLight.ts), which follows a drag through the light draft. Letting go applies the change as one step.
 */
export function KonvaShadowBodies({
  editing,
  snapToGrid,
  visuals,
  onChange,
}: {
  /** The selected entity while its body can be edited. */
  editing: EntityData | null
  snapToGrid: boolean
  visuals: React.RefObject<Visuals>
  onChange: (entityId: string, patch: Partial<ShadowBodyProps>) => void
}) {
  const [draft, setDraft] = useState<Partial<ShadowBodyProps> | null>(null)
  const picked = usePickedHandle()
  const keyOf = (h: ShadowBodyHandle) => `shadow:${editing?.id}:${h}`
  const pickedPart = SHADOW_BODY_HANDLES.find((h) => editing && picked === keyOf(h))
  const committed = editing?.components.ShadowBody ? (normalizeProps('ShadowBody', editing.components.ShadowBody) as ShadowBodyProps) : null
  useNudge(pickedPart ? picked : null, (dx, dy) => {
    const at = committed && pickedPart ? shadowBodyHandlePoints(committed, editing!)[pickedPart] : undefined
    if (!committed || !at || !pickedPart) return
    const patch = dragShadowBodyHandle(pickedPart, committed, editing!, { x: at.x + dx, y: at.y + dy }, false)
    if (shadowBodyPatchChanges(committed, patch)) onChange(editing!.id, patch)
  })
  useEffect(() => () => setLightDraft(null), [editing?.id])
  if (!editing || !committed) return null

  const current = { ...committed, ...draft }
  const anchor = { x: editing.x, y: editing.y }
  const places = shadowBodyHandlePoints(current, anchor)
  return (
    <Group name="shadow-bodies">
      <Shape
        name="shadow-body"
        listening={false}
        sceneFunc={(context, shape) => {
          const at = drawnAnchor(visuals.current, editing.id, editing.x, editing.y)
          const ctx = context._context as CanvasRenderingContext2D
          const scale = shape.getStage()?.scaleX() || 1
          if (current.shape === 'outline') drawFoot(ctx, at.x, at.y + current.offsetY, scale)
          else if (current.shape === 'oval') drawOval(ctx, shadowOval(current, at.x, at.y), scale)
          else if (current.shape === 'block') drawBody(ctx, shadowBox(current, at.x, at.y), scale)
        }}
      />
      <KonvaHandles
        name="shadow-body"
        props={committed}
        handles={SHADOW_BODY_HANDLES.flatMap((handle) => {
          const at = places[handle]
          return at ? [{ handle, at, cursor: shadowBodyHandleCursor(handle), ...(handle === 'move' ? { round: STROKE } : {}) }] : []
        })}
        picked={pickedPart}
        pickKey={keyOf}
        drag={(handle, from, pointer) => dragShadowBodyHandle(handle, from, anchor, pointer, snapToGrid)}
        place={(handle, props) => shadowBodyHandlePoints(props, anchor)[handle]}
        onDraft={(patch) => {
          setDraft(patch)
          setLightDraft(patch && { id: editing.id, patch })
        }}
        onDone={(from, patch) => {
          if (shadowBodyPatchChanges(from, patch)) onChange(editing.id, patch)
        }}
      />
    </Group>
  )
}
