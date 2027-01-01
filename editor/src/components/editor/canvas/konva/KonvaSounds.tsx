import React, { useState } from 'react'
import { Group, Shape } from 'react-konva'
import type { EntityData } from '@/types/editor'
import type { SoundProps } from '../../../../../../shared/engine/types'
import type { SoundField } from '../../../../../../shared/engine/sound'
import { normalizeProps } from '../../../../../../shared/engine/components'
import { SOUND_HANDLES, dragSoundHandle, soundField, soundHandleCursor, soundHandlePoints, type SoundHandle } from '@/lib/soundHandles'
import { useNudge, usePickedHandle } from '@/lib/nudgeTarget'
import type { Point } from '@/lib/shadowBodyHandles'
import { SOUND_RGB } from './entityDraw'
import { drawnAnchor, type Visuals } from './KonvaEntities'
import { KonvaHandles } from './KonvaHandles'

const TILE = 32

/** The two circles round a point: full volume inside the first, silent outside the second. */
function drawCircles(ctx: CanvasRenderingContext2D, p: SoundProps, anchor: Point, scale: number) {
  const x = anchor.x + p.offsetX
  const y = anchor.y + p.offsetY
  const ring = (tiles: number) => {
    ctx.beginPath()
    ctx.arc(x, y, tiles * TILE, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
  ctx.setLineDash([6 / scale, 4 / scale])
  ring(p.outer)
  ctx.setLineDash([])
  if (p.inner > 0) ring(p.inner)
}

/** Where the outline round the Areas is made before it goes on the map (one for all: only one Sound is selected). */
let sheet: HTMLCanvasElement | null = null

/**
 * The same two distances around the Areas. A stroke of that width with round corners is everything within reach; the same stroke a
 * little thinner cut out of it leaves the outline.
 */
function drawField(ctx: CanvasRenderingContext2D, p: SoundProps, anchor: Point, field: SoundField, scale: number) {
  const { width, height } = ctx.canvas
  sheet ??= document.createElement('canvas')
  if (sheet.width !== width) sheet.width = width
  if (sheet.height !== height) sheet.height = height
  const c = sheet.getContext('2d')
  if (!c) return
  const line = 1.5 / scale
  const shape = new Path2D()
  for (const r of field.rects) shape.rect(anchor.x + r.left, anchor.y + r.top, r.right - r.left, r.bottom - r.top)
  for (const s of field.shapes) {
    s.points.forEach((q, i) => (i === 0 ? shape.moveTo(anchor.x + q.x, anchor.y + q.y) : shape.lineTo(anchor.x + q.x, anchor.y + q.y)))
    if (s.closed) shape.closePath()
  }
  for (const tiles of [p.outer, p.inner]) {
    if (!(tiles > 0)) continue
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, width, height)
    c.setTransform(ctx.getTransform())
    c.lineJoin = 'round'
    c.lineCap = 'round'
    const cover = (px: number) => {
      c.lineWidth = Math.max(0.01, px * 2)
      c.stroke(shape)
      c.fill(shape)
    }
    c.fillStyle = c.strokeStyle = `rgb(${SOUND_RGB})`
    cover(tiles * TILE + line / 2)
    c.globalCompositeOperation = 'destination-out'
    cover(tiles * TILE - line / 2)
    c.globalCompositeOperation = 'source-over'
    c.fillStyle = c.strokeStyle = `rgba(${SOUND_RGB},0.06)`
    c.lineWidth = tiles * TILE * 2
    c.stroke(shape)
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(sheet, 0, 0)
    ctx.restore()
  }
}

/** The Sound of the selected node: how far it is heard, with its handles (lib/soundHandles.ts). */
export function KonvaSounds({
  editing,
  snapToGrid,
  visuals,
  onChange,
}: {
  /** The selected entity while its sound can be edited. */
  editing: EntityData | null
  snapToGrid: boolean
  visuals: React.RefObject<Visuals>
  onChange: (entityId: string, patch: Partial<SoundProps>) => void
}) {
  const [draft, setDraft] = useState<Partial<SoundProps> | null>(null)
  const picked = usePickedHandle()
  const keyOf = (h: SoundHandle) => `sound:${editing?.id}:${h}`
  const pickedPart = SOUND_HANDLES.find((h) => editing && picked === keyOf(h))
  const committed = editing?.components.Sound ? (normalizeProps('Sound', editing.components.Sound) as SoundProps) : null
  const anchor = { x: editing?.x ?? 0, y: editing?.y ?? 0 }
  const field = committed && soundField(committed, editing?.components.Area, anchor)
  const commit = (from: SoundProps, patch: Partial<SoundProps>) => {
    if (editing && (Object.keys(patch) as (keyof SoundProps)[]).some((k) => from[k] !== patch[k])) onChange(editing.id, patch)
  }
  useNudge(pickedPart ? picked : null, (dx, dy) => {
    const at = committed && pickedPart ? soundHandlePoints(committed, anchor, field)[pickedPart] : undefined
    if (!committed || !pickedPart || !at) return
    // a distance moves in steps an arrow key's pixel is too short for
    const far = pickedPart === 'point' ? 1 : 1.6
    commit(committed, dragSoundHandle(pickedPart, committed, anchor, field, { x: at.x + dx * far, y: at.y + dy * far }, false))
  })
  if (!editing || !committed) return null

  const current = { ...committed, ...draft }
  const places = soundHandlePoints(current, anchor, field)
  return (
    <Group name="sounds">
      <Shape
        name="sound-shape"
        listening={false}
        sceneFunc={(context, shape) => {
          const at = drawnAnchor(visuals.current, editing.id, editing.x, editing.y)
          const ctx = context._context as CanvasRenderingContext2D
          const scale = shape.getStage()?.scaleX() || 1
          ctx.save()
          ctx.strokeStyle = `rgb(${SOUND_RGB})`
          ctx.fillStyle = `rgba(${SOUND_RGB},0.06)`
          ctx.lineWidth = 1.5 / scale
          if (current.from === 'point') drawCircles(ctx, current, at, scale)
          else if (field) drawField(ctx, current, at, field, scale)
          ctx.restore()
        }}
      />
      <KonvaHandles
        name="sound"
        props={committed}
        handles={SOUND_HANDLES.flatMap((handle) => {
          const at = places[handle]
          return at ? [{ handle, at, cursor: soundHandleCursor(handle), ...(handle === 'point' ? { round: `rgb(${SOUND_RGB})`, yieldsTo: anchor } : {}) }] : []
        })}
        picked={pickedPart}
        pickKey={keyOf}
        drag={(handle, from, pointer) => dragSoundHandle(handle, from, anchor, field, pointer, snapToGrid)}
        place={(handle, props) => soundHandlePoints(props, anchor, field)[handle]}
        onDraft={setDraft}
        onDone={commit}
      />
    </Group>
  )
}
