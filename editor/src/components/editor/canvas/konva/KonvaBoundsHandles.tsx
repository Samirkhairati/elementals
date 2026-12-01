import { useRef, useState } from 'react'
import { Group, Shape } from 'react-konva'
import type Konva from 'konva'
import { LIMIT_HANDLES, dragLimitHandle, limitHandleCursor, limitHandlePoints, type LimitBox, type LimitHandle } from '@/lib/cameraLimitHandles'
import { setStageCursor } from '../canvasUtils'

const FRAME = 'rgba(255,255,255,0.35)'
const ACTIVE = 'rgba(167,139,250,0.95)'
const HANDLE_PX = 9
const HANDLE_HIT_PX = 16
/** The bounds have corners and edges to drag, no middle: moving them all is moving the content. */
const HANDLES = LIMIT_HANDLES.filter((h): h is Exclude<LimitHandle, 'move'> => h !== 'move')

const square = (px: number) => (context: Konva.Context, shape: Konva.Shape) => {
  const half = px / 2 / (shape.getStage()?.scaleX() || 1)
  context.beginPath()
  context.rect(-half, -half, half * 2, half * 2)
  context.closePath()
  context.fillStrokeShape(shape)
}
const DRAW = square(HANDLE_PX)
const HIT = square(HANDLE_HIT_PX)

/** What dragging the bounds from `width` x `height` tiles to `box` does to each edge, in tiles (positive grows). */
export function boundsEdges(width: number, height: number, box: LimitBox): { left: number; top: number; right: number; bottom: number } {
  return { left: -box.limitX, top: -box.limitY, right: box.limitX + box.limitW - width, bottom: box.limitY + box.limitH - height }
}

/**
 * The map's bounds on the infinite canvas (docs/scenes-and-maps-plan.md phase 3): a thin frame around what the game gets, and
 * while the map itself is selected (nothing else is) handles on its corners and edges. Dragging one moves that edge by whole
 * tiles; letting go applies it as one step (`onChange`, edges in tiles), keeping every painted cell (past the bounds they are
 * kept and drawn, not exported). Growing or shrinking on the left or top moves the content, so the map still starts at (0, 0)
 * for the game; `onShift` keeps it where it was on screen.
 */
export function KonvaBoundsHandles({
  width,
  height,
  editable,
  onChange,
  onShift,
}: {
  width: number
  height: number
  editable: boolean
  onChange?: (edges: { left: number; top: number; right: number; bottom: number }) => void
  onShift?: (dx: number, dy: number) => void
}) {
  const [draft, setDraft] = useState<LimitBox | null>(null)
  const start = useRef<LimitBox | null>(null)
  const committed: LimitBox = { limitX: 0, limitY: 0, limitW: width, limitH: height }
  const box = draft ?? committed
  const places = limitHandlePoints(box)

  return (
    <Group name="bounds-handles">
      <Shape
        name="bounds-frame"
        listening={false}
        sceneFunc={(context, shape) => {
          const ctx = context._context as CanvasRenderingContext2D
          const s = shape.getStage()?.scaleX() || 1
          const { nw, se } = limitHandlePoints(box)
          ctx.save()
          ctx.lineWidth = (draft ? 2 : 1) / s
          if (draft) ctx.setLineDash([6 / s, 4 / s])
          ctx.strokeStyle = draft || editable ? ACTIVE : FRAME
          ctx.strokeRect(nw.x, nw.y, se.x - nw.x, se.y - nw.y)
          if (draft) {
            ctx.setLineDash([])
            ctx.font = `${11 / s}px "JetBrains Mono", ui-monospace, monospace`
            ctx.fillStyle = '#ede9fe'
            ctx.fillText(`bounds ${draft.limitW} × ${draft.limitH} tiles`, nw.x + 4 / s, nw.y - 6 / s)
          }
          ctx.restore()
        }}
      />
      {editable && onChange &&
        HANDLES.map((handle) => (
          <Shape
            key={handle}
            name={`bounds-${handle}`}
            x={places[handle].x}
            y={places[handle].y}
            draggable
            fill="#ffffff"
            stroke="rgba(15,23,42,0.9)"
            strokeWidth={1.5}
            strokeScaleEnabled={false}
            sceneFunc={DRAW}
            hitFunc={HIT}
            onMouseDown={(e) => {
              e.cancelBubble = true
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
              e.target.position(limitHandlePoints(next)[handle])
            }}
            onDragEnd={(e) => {
              e.cancelBubble = true
              const done = draft ?? dragLimitHandle(handle, start.current ?? committed, { x: e.target.x(), y: e.target.y() })
              start.current = null
              setDraft(null)
              const edges = boundsEdges(width, height, done)
              if (!edges.left && !edges.top && !edges.right && !edges.bottom) {
                e.target.position(limitHandlePoints(committed)[handle])
                return
              }
              onChange(edges)
              // the content moved by the left / top growth: the view follows it
              if (edges.left || edges.top) onShift?.(edges.left * 32, edges.top * 32)
            }}
          />
        ))}
    </Group>
  )
}
