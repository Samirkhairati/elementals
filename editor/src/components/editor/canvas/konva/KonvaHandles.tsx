import { useRef } from 'react'
import { Shape } from 'react-konva'
import type Konva from 'konva'
import type { Point } from '@/lib/shadowBodyHandles'
import { pickHandle } from '@/lib/nudgeTarget'
import { setStageCursor } from '../canvasUtils'

/** The handle clicked last: the arrow keys move it (lib/nudgeTarget.ts). */
const PICKED = '#38bdf8'
/** Handle size on screen, whatever the zoom (px); the grab area is a little bigger. */
const HANDLE_PX = 9
const HANDLE_HIT_PX = 16
/** Closer than this on screen to what it yields to, a handle would take the clicks meant for it. */
const YIELD_PX = 14

/** Whether a handle at `at` would cover `to` at this zoom. */
export const covers = (at: Point, to: Point, scale: number): boolean => Math.hypot(at.x - to.x, at.y - to.y) * scale < YIELD_PX

/** A square, or a circle, drawn at the same screen size at any zoom. */
const shapeOf = (round: boolean, px: number) => (context: Konva.Context, shape: Konva.Shape) => {
  const scale = shape.getStage()?.scaleX() || 1
  const to = shape.getAttr('yieldsTo') as Point | undefined
  if (to && covers(shape.position(), to, scale)) return
  const half = px / 2 / scale
  context.beginPath()
  if (round) context.arc(0, 0, half, 0, Math.PI * 2)
  else context.rect(-half, -half, half * 2, half * 2)
  context.closePath()
  context.fillStrokeShape(shape)
}
const DRAW = { round: shapeOf(true, HANDLE_PX), square: shapeOf(false, HANDLE_PX) }
const HIT = { round: shapeOf(true, HANDLE_HIT_PX), square: shapeOf(false, HANDLE_HIT_PX) }

export interface HandleSpec<H extends string> {
  handle: H
  at: Point
  /** A circle in this colour instead of a white square. */
  round?: string
  cursor: string
  /** The node's anchor, for a handle that starts out near it: zoomed out, where it would cover it, it is not there. */
  yieldsTo?: Point
}

/**
 * The draggable handles of a component on the map (a Shadow Body, a Light). `drag` turns a pointer into the patch the handle makes of
 * the props the drag started with, `place` says where the handle then sits (it stays on the thing, not under the mouse); `onDraft`
 * shows it while dragging, `onDone` gets the finished one. `pickKey` names a handle for the arrow keys.
 */
export function KonvaHandles<H extends string, P extends object, Patch extends Partial<P>>({
  name,
  props,
  handles,
  picked,
  pickKey,
  drag,
  place,
  onDraft,
  onDone,
}: {
  name: string
  props: P
  handles: readonly HandleSpec<H>[]
  picked: H | undefined
  pickKey: (handle: H) => string
  drag: (handle: H, from: P, pointer: Point) => Patch
  place: (handle: H, props: P) => Point | undefined
  onDraft: (patch: Patch | null) => void
  onDone: (from: P, patch: Patch) => void
}) {
  const start = useRef<P | null>(null)
  const last = useRef<Patch | null>(null)
  return handles.map(({ handle, at, round, cursor, yieldsTo }) => (
    <Shape
      key={handle}
      name={`${name}-${handle}`}
      x={at.x}
      y={at.y}
      draggable
      yieldsTo={yieldsTo}
      fill={handle === picked ? PICKED : (round ?? '#ffffff')}
      stroke="rgba(15,23,42,0.9)"
      strokeWidth={1.5}
      strokeScaleEnabled={false}
      sceneFunc={DRAW[round ? 'round' : 'square']}
      hitFunc={HIT[round ? 'round' : 'square']}
      onMouseDown={(e) => {
        e.cancelBubble = true
        pickHandle(pickKey(handle))
      }}
      onMouseEnter={(e) => setStageCursor(e.target.getStage(), cursor)}
      onMouseLeave={(e) => setStageCursor(e.target.getStage(), '')}
      onDragStart={(e) => {
        e.cancelBubble = true
        start.current = props
        last.current = null
      }}
      onDragMove={(e) => {
        e.cancelBubble = true
        const from = start.current ?? props
        const patch = drag(handle, from, { x: e.target.x(), y: e.target.y() })
        last.current = patch
        onDraft(patch)
        const now = place(handle, { ...from, ...patch })
        if (now) e.target.position(now)
      }}
      onDragEnd={(e) => {
        e.cancelBubble = true
        const from = start.current ?? props
        const done = last.current
        start.current = null
        last.current = null
        onDraft(null)
        if (done) onDone(from, done)
      }}
    />
  ))
}
