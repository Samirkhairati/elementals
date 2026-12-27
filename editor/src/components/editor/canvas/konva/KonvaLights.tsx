import React, { useEffect, useState } from 'react'
import { Group, Shape } from 'react-konva'
import type { EntityData } from '@/types/editor'
import type { LightProps } from '../../../../../../shared/engine/types'
import { normalizeProps } from '../../../../../../shared/engine/components'
import { lightIn } from '../../../../../../shared/engine/light'
import { useTimeProfile } from '@/lib/timeProfile'
import { LIGHT_HANDLES, dragLightHandle, lampFoot, lightHandleCursor, lightHandlePoints, type LightHandle } from '@/lib/lightHandles'
import { SNAP_BODY_PX, type Point } from '@/lib/shadowBodyHandles'
import { setLightDraft } from '@/lib/look/mapLight'
import { setSunPreviewHour, useSunPreview } from '@/lib/gameView'
import { useNudge, usePickedHandle } from '@/lib/nudgeTarget'
import { drawnAnchor, type Visuals } from './KonvaEntities'
import { KonvaHandles } from './KonvaHandles'

const STROKE = '#fbbf24'

/** The reach of a lamp on the ground, its foot and the line up to its bulb. */
function drawLamp(ctx: CanvasRenderingContext2D, p: LightProps, anchor: Point, scale: number) {
  const foot = lampFoot(p, anchor)
  const a = (p.direction * Math.PI) / 180
  const half = (p.spread * Math.PI) / 360
  ctx.beginPath()
  if (p.type === 'cone' && p.spread < 360) {
    ctx.moveTo(foot.x, foot.y)
    ctx.arc(foot.x, foot.y, p.radius, a - half, a + half)
    ctx.closePath()
  } else ctx.arc(foot.x, foot.y, p.radius, 0, Math.PI * 2)
  ctx.setLineDash([6 / scale, 4 / scale])
  ctx.stroke()
  ctx.setLineDash([])
  ctx.beginPath()
  ctx.moveTo(foot.x, foot.y)
  ctx.lineTo(foot.x, foot.y - p.height)
  ctx.stroke()
}

/** The way the sun's shadows fall. */
function drawArrow(ctx: CanvasRenderingContext2D, from: Point, to: Point, scale: number) {
  const way = Math.atan2(to.y - from.y, to.x - from.x)
  const head = 12 / scale
  ctx.beginPath()
  ctx.arc(from.x, from.y, 7 / scale, 0, Math.PI * 2)
  ctx.moveTo(from.x, from.y)
  ctx.lineTo(to.x, to.y)
  for (const side of [-0.45, 0.45]) {
    ctx.moveTo(to.x, to.y)
    ctx.lineTo(to.x - Math.cos(way + side) * head, to.y - Math.sin(way + side) * head)
  }
  ctx.stroke()
}

/**
 * The Light of the selected node with its handles (lib/lightHandles.ts): a lamp's foot, bulb, reach and cone; the sun's arrow, which
 * says where shadows fall and how long they are. The light itself is drawn with the map (lib/look/mapLight.ts) and follows a drag.
 */
export function KonvaLights({
  editing,
  snapToGrid,
  visuals,
  onChange,
}: {
  /** The selected entity while its light can be edited. */
  editing: EntityData | null
  snapToGrid: boolean
  visuals: React.RefObject<Visuals>
  onChange: (entityId: string, patch: Partial<LightProps>) => void
}) {
  const [draft, setDraft] = useState<Partial<LightProps> | null>(null)
  const { hour, settings } = useSunPreview()
  const now = { hour, settings }
  const picked = usePickedHandle()
  const keyOf = (h: LightHandle) => `light:${editing?.id}:${h}`
  const pickedPart = LIGHT_HANDLES.find((h) => editing && picked === keyOf(h))
  const profile = useTimeProfile()
  const committed = editing?.components.Light ? lightIn(normalizeProps('Light', editing.components.Light) as LightProps, profile) : null
  const commit = (from: LightProps, patch: Partial<LightProps>) => {
    if (editing && (Object.keys(patch) as (keyof LightProps)[]).some((k) => from[k] !== patch[k])) onChange(editing.id, patch)
  }
  useNudge(pickedPart ? picked : null, (dx, dy) => {
    const at = committed && pickedPart ? lightHandlePoints(committed, editing!, now)[pickedPart] : undefined
    if (!committed || !at || !pickedPart) return
    // the sun's hour moves in steps an arrow key's pixel is too short for
    const far = pickedPart === 'sun' ? 4 : 1
    commit(committed, dragLightHandle(pickedPart, committed, editing!, { x: at.x + dx * far, y: at.y + dy * far }, now))
  })
  useEffect(() => () => setLightDraft(null), [editing?.id])
  if (!editing || !committed) return null

  const current = { ...committed, ...draft }
  const anchor = { x: editing.x, y: editing.y }
  const places = lightHandlePoints(current, anchor, now)
  return (
    <Group name="lights">
      <Shape
        name="light-shape"
        listening={false}
        sceneFunc={(context, shape) => {
          const at = drawnAnchor(visuals.current, editing.id, editing.x, editing.y)
          const ctx = context._context as CanvasRenderingContext2D
          const scale = shape.getStage()?.scaleX() || 1
          ctx.save()
          ctx.strokeStyle = STROKE
          ctx.lineWidth = 1.5 / scale
          if (current.type !== 'sun') drawLamp(ctx, current, at, scale)
          else if (places.sun) drawArrow(ctx, at, { x: places.sun.x + at.x - anchor.x, y: places.sun.y + at.y - anchor.y }, scale)
          ctx.restore()
        }}
      />
      <KonvaHandles
        name="light"
        props={committed}
        handles={LIGHT_HANDLES.flatMap((handle) => {
          const at = places[handle]
          return at ? [{ handle, at, cursor: lightHandleCursor(handle), ...(handle === 'radius' || handle === 'spread' ? {} : { round: STROKE }) }] : []
        })}
        picked={pickedPart}
        pickKey={keyOf}
        drag={(handle, from, pointer) => dragLightHandle(handle, from, anchor, pointer, now, snapToGrid ? SNAP_BODY_PX : 1)}
        place={(handle, props) => (handle === 'sun' ? undefined : lightHandlePoints(props, anchor, now)[handle])}
        onDraft={(patch) => {
          // the arrow says the hour from now on, not the one being tried on a card
          if (patch && 'hour' in patch) setSunPreviewHour(null)
          setDraft(patch)
          setLightDraft(patch && { id: editing.id, patch })
        }}
        onDone={commit}
      />
    </Group>
  )
}
