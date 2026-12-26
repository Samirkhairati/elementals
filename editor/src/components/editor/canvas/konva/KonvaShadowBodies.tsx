import React, { useMemo, useRef, useState } from 'react'
import { Group, Shape } from 'react-konva'
import type Konva from 'konva'
import type { EntityData } from '@/types/editor'
import type { ShadowBodyProps, SpriteAssetInfo } from '../../../../../../shared/engine/types'
import { normalizeProps } from '../../../../../../shared/engine/components'
import { shadowBox, shadowBoxOnScreen, shadowPolygon, type ShadowBox } from '../../../../../../shared/engine/shadowBody'
import { sunAt } from '../../../../../../shared/sun'
import { drawOutlineShadows, outlinePictures, type OutlinePicture } from '@/lib/outlineShadows'
import type { SceneIndex } from '@/lib/sceneIndex'
import { useSpriteImagesVersion } from '@/lib/spriteImages'
import { useSunPreview } from '@/lib/gameView'
import { FOOT_HANDLE_PX, SHADOW_BODY_HANDLES, dragShadowBodyHandle, shadowBodyHandleCursor, shadowBodyHandlePoints, shadowBodyPatchChanges, type ShadowBodyHandle } from '@/lib/shadowBodyHandles'
import { pickHandle, useNudge, usePickedHandle } from '@/lib/nudgeTarget'
import { setStageCursor } from '../canvasUtils'
import { drawnAnchor, type Visuals } from './KonvaEntities'

const STROKE = '#fbbf24'
/** The handle clicked last: the arrow keys move it (lib/nudgeTarget.ts). */
const PICKED = '#38bdf8'
/** Handle size on screen, whatever the zoom (px); the grab area is a little bigger. */
const HANDLE_PX = 9
const HANDLE_HIT_PX = 16

/** A square (a circle for the one that moves the body) drawn at the same screen size at any zoom. */
const shapeOf = (handle: ShadowBodyHandle, px: number) => (context: Konva.Context, shape: Konva.Shape) => {
  const half = px / 2 / (shape.getStage()?.scaleX() || 1)
  context.beginPath()
  if (handle === 'move') context.arc(0, 0, half, 0, Math.PI * 2)
  else context.rect(-half, -half, half * 2, half * 2)
  context.closePath()
  context.fillStrokeShape(shape)
}
const DRAW = Object.fromEntries(SHADOW_BODY_HANDLES.map((h) => [h, shapeOf(h, HANDLE_PX)])) as Record<ShadowBodyHandle, ReturnType<typeof shapeOf>>
const HIT = Object.fromEntries(SHADOW_BODY_HANDLES.map((h) => [h, shapeOf(h, HANDLE_HIT_PX)])) as Record<ShadowBodyHandle, ReturnType<typeof shapeOf>>

/** The shadows on the ground as one dark area, left out where a body itself is on the picture (the game shades those by height). */
function drawGroundShadows(ctx: CanvasRenderingContext2D, boxes: readonly ShadowBox[], sun: { x: number; y: number; strength: number }, map: { width: number; height: number }) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, map.width, map.height)
  ctx.clip()
  for (const b of boxes) {
    const r = shadowBoxOnScreen(b)
    ctx.beginPath()
    ctx.rect(-1e5, -1e5, 2e5, 2e5)
    ctx.rect(r.x, r.y, r.width, r.height)
    ctx.clip('evenodd')
  }
  ctx.beginPath()
  for (const b of boxes) {
    shadowPolygon(b, sun).forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
    ctx.closePath()
  }
  ctx.fillStyle = `rgba(10,13,31,${sun.strength})`
  ctx.fill()
  ctx.restore()
}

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
 * The Shadow Bodies of the map (docs/lighting.md): the shadows all of them throw on the ground at the hour of the game settings
 * (or the card's Preview hour), and for the selected node its body with handles (lib/shadowBodyHandles.ts): the top of the wall =
 * height, the far edge of the roof = depth, the ridge = rise, the sides = width, the round one moves the foot. Letting go
 * applies the change as one step (`onChange` = `updateComponentProps(id, 'ShadowBody', patch)`).
 */
export function KonvaShadowBodies({
  index,
  spriteAssets,
  entities,
  editing,
  mapPx,
  snapToGrid,
  visuals,
  onChange,
}: {
  /** The map's tree: the pictures inside a node whose body has the shape Sprite outline. */
  index: SceneIndex
  spriteAssets: Record<string, SpriteAssetInfo>
  /** The shown entities. */
  entities: readonly EntityData[]
  /** The selected entity while its body can be edited. */
  editing: EntityData | null
  mapPx: { width: number; height: number }
  snapToGrid: boolean
  visuals: React.RefObject<Visuals>
  onChange: (entityId: string, patch: Partial<ShadowBodyProps>) => void
}) {
  const [draft, setDraft] = useState<Partial<ShadowBodyProps> | null>(null)
  const last = useRef<Partial<ShadowBodyProps> | null>(null)
  const start = useRef<ShadowBodyProps | null>(null)
  const { settings, hour } = useSunPreview()

  const bodies = useMemo(
    () => entities.flatMap((e) => (e.components.ShadowBody && e.components.Sprite?.visible !== false ? [{ entity: e, props: normalizeProps('ShadowBody', e.components.ShadowBody) as ShadowBodyProps }] : [])),
    [entities]
  )
  const picked = usePickedHandle()
  const pickedPart = SHADOW_BODY_HANDLES.find((h) => editing && picked === `shadow:${editing.id}:${h}`)
  useNudge(pickedPart ? picked : null, (dx, dy) => {
    const props = editing?.components.ShadowBody ? (normalizeProps('ShadowBody', editing.components.ShadowBody) as ShadowBodyProps) : null
    const at = props && pickedPart ? shadowBodyHandlePoints(props, editing!)[pickedPart] : undefined
    if (!props || !at || !pickedPart) return
    const patch = dragShadowBodyHandle(pickedPart, props, editing!, { x: at.x + dx, y: at.y + dy }, false)
    if (shadowBodyPatchChanges(props, patch)) onChange(editing!.id, patch)
  })
  const imagesVersion = useSpriteImagesVersion()
  const outlines = useMemo(() => bodies.flatMap(({ entity, props }) => (props.shape === 'outline' ? outlinePictures(index, entity, props) : [])), [bodies, index])
  if (bodies.length === 0 && !editing?.components.ShadowBody) return null

  const sun = sunAt(hour, settings)
  const committed = editing?.components.ShadowBody ? (normalizeProps('ShadowBody', editing.components.ShadowBody) as ShadowBodyProps) : null
  const current = committed ? { ...committed, ...draft } : null
  const anchor = editing ? { x: editing.x, y: editing.y } : { x: 0, y: 0 }
  const places = current ? shadowBodyHandlePoints(current, anchor) : {}

  const follow = (handle: ShadowBodyHandle, e: Konva.KonvaEventObject<DragEvent>) => {
    if (!committed) return
    e.cancelBubble = true
    const from = start.current ?? committed
    const patch = dragShadowBodyHandle(handle, from, anchor, { x: e.target.x(), y: e.target.y() }, snapToGrid)
    last.current = patch
    setDraft(patch)
    // the handle sits on the body, not wherever the mouse is
    const at = shadowBodyHandlePoints({ ...from, ...patch }, anchor)[handle]
    if (at) e.target.position(at)
  }

  return (
    <Group name="shadow-bodies">
      <Shape
        key={`ground-${imagesVersion}`}
        name="ground-shadows"
        listening={false}
        sceneFunc={(context) => {
          if (sun.strength <= 0) return
          const ctx = context._context as CanvasRenderingContext2D
          const blocks = bodies.filter(({ props }) => props.shape === 'block')
          const at = (o: OutlinePicture) => drawnAnchor(visuals.current, o.entityId, o.x, o.y)
          drawOutlineShadows(ctx, outlines, spriteAssets, at, sun, mapPx)
          if (blocks.length === 0) return
          const boxes = blocks.map(({ entity, props }) => {
            const at = drawnAnchor(visuals.current, entity.id, entity.x, entity.y)
            return shadowBox(entity.id === editing?.id && current ? current : props, at.x, at.y)
          })
          drawGroundShadows(ctx, boxes, sun, mapPx)
        }}
      />
      {editing && current && committed && (
        <>
          <Shape
            name="shadow-body"
            listening={false}
            sceneFunc={(context, shape) => {
              const at = drawnAnchor(visuals.current, editing.id, editing.x, editing.y)
              const ctx = context._context as CanvasRenderingContext2D
              const scale = shape.getStage()?.scaleX() || 1
              if (current.shape === 'outline') drawFoot(ctx, at.x, at.y + current.offsetY, scale)
              else drawBody(ctx, shadowBox(current, at.x, at.y), scale)
            }}
          />
          {SHADOW_BODY_HANDLES.map((handle) => {
            const at = places[handle]
            if (!at) return null
            return (
              <Shape
                key={handle}
                name={`shadow-body-${handle}`}
                x={at.x}
                y={at.y}
                draggable
                fill={handle === pickedPart ? PICKED : handle === 'move' ? STROKE : '#ffffff'}
                stroke="rgba(15,23,42,0.9)"
                strokeWidth={1.5}
                strokeScaleEnabled={false}
                sceneFunc={DRAW[handle]}
                hitFunc={HIT[handle]}
                onMouseDown={(e) => {
                  e.cancelBubble = true
                  pickHandle(`shadow:${editing.id}:${handle}`)
                }}
                onMouseEnter={(e) => setStageCursor(e.target.getStage(), shadowBodyHandleCursor(handle))}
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
                  if (done && shadowBodyPatchChanges(from, done)) onChange(editing.id, done)
                }}
              />
            )
          })}
        </>
      )}
    </Group>
  )
}
