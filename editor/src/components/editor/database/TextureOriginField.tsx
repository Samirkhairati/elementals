// Select › Rendering › Texture origin: the numbers, and the tile on a little piece of the map so the offset can be seen and
// dragged. Map grid in white, the painted cell and its anchor in amber, the tile's own cells in blue (they move with it).

import { useEffect, useRef, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import type { TilesetData } from '@/types/editor'
import { CELL, tileDrawBox, type Point, type TileData } from '../../../../../shared/tileset'
import { gridLines, movedOrigin, ORIGIN_ANCHOR, ORIGIN_STEP, originView, type OriginView } from '@/lib/originView'
import { prepareCanvas } from '@/lib/canvas2d'
import { drawTile, tileDrawing, type DrawnTile } from '@/lib/tileDraw'
import { usePicture } from '@/lib/tilesetPictures'
import { trackWindowDrag } from '@/lib/windowDrag'
import { Field, FieldRow, IconButton, NumberField } from '../ui/controls'

const MAX_W = 216
/** The view fits this height, whatever the tile's size: the cards below stay where they are from tile to tile. */
const MAX_H = 192
const ANCHOR = '#fbbf24'
const TILE = '#38bdf8'
const NUDGE: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } }

interface Props {
  tileset: Pick<TilesetData, 'dataUrl'>
  tile: DrawnTile
  data: TileData | undefined
  timeMs?: number
  onChange: (origin: Point) => void
}

export function TextureOriginField({ tileset, tile, data, timeMs = 0, onChange }: Props) {
  const saved = data?.origin ?? { x: 0, y: 0 }
  /** While dragging: where the picture is, and the view it started in (which must not move under the mouse). */
  const [drag, setDrag] = useState<{ origin: Point; view: OriginView } | null>(null)
  const origin = drag?.origin ?? saved
  const view = drag?.view ?? originView(data, saved, MAX_W, MAX_H)
  const k = view.scale
  const width = view.w * k
  const height = view.h * k

  const canvas = useRef<HTMLCanvasElement>(null)
  const img = usePicture(tileset.dataUrl)
  useEffect(() => {
    if (!canvas.current || !img) return
    const ctx = prepareCanvas(canvas.current, width, height)
    if (!ctx) return
    ctx.imageSmoothingEnabled = false
    ctx.scale(k, k)
    // `drawTile` adds the origin it knows; what is shown is the one being dragged
    const known = tileDrawing(tile, 0, 0).data?.origin ?? { x: 0, y: 0 }
    ctx.translate(origin.x - known.x - view.x, origin.y - known.y - view.y)
    drawTile(ctx, img, tile, 0, 0, timeMs)
  })

  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return
    const from = { x: e.clientX, y: e.clientY }
    let last = saved
    trackWindowDrag({
      move: (m) => {
        last = movedOrigin(saved, (m.clientX - from.x) / k, (m.clientY - from.y) / k, m.shiftKey)
        setDrag({ origin: last, view })
      },
      up: () => {
        setDrag(null)
        if (last.x !== saved.x || last.y !== saved.y) onChange(last)
      },
    })
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    const by = NUDGE[e.key]
    if (!by) return
    e.preventDefault()
    const step = e.shiftKey ? ORIGIN_STEP : 1
    onChange({ x: saved.x + by.x * step, y: saved.y + by.y * step })
  }

  const X = (x: number) => (x - view.x) * k
  const Y = (y: number) => (y - view.y) * k
  const lines = gridLines(view)
  const box = tileDrawBox({ ...data, origin }, 0, 0)
  const corner = { x: X(box.x), y: Y(box.y + box.h) }
  const anchor = { x: X(ORIGIN_ANCHOR.x), y: Y(ORIGIN_ANCHOR.y) }
  const inner = (length: number) => Array.from({ length: length / CELL - 1 }, (_, i) => (i + 1) * CELL)
  const moved = origin.x !== 0 || origin.y !== 0

  return (
    <Field
      label="Texture origin"
      stack
      info={
        <>
          Moves where the tile draws, in map pixels (+ = right / down); the cell it is painted on stays. A tall cliff edge whose wall hangs below its cell: y = 32.
          <br /><br />
          White: the map&apos;s grid. Amber: the painted cell and its anchor, where the picture&apos;s bottom-left corner goes at 0, 0. Blue: the tile&apos;s own cells.
          <br /><br />
          Drag the picture, or click it and use the arrow keys. Shift moves in quarter cells.
        </>
      }
    >
      <div className="flex flex-col gap-1.5">
        <FieldRow>
          <NumberField aria-label="Texture origin x" size="xs" value={origin.x} onCommit={(x) => onChange({ x, y: saved.y })} />
          <NumberField aria-label="Texture origin y" size="xs" value={origin.y} onCommit={(y) => onChange({ x: saved.x, y })} />
          <IconButton title="Back to 0, 0" aria-label="Reset texture origin" disabled={!moved} onClick={() => onChange({ x: 0, y: 0 })}><RotateCcw /></IconButton>
        </FieldRow>
        <div style={{ minHeight: MAX_H }}>
        <div
          role="application"
          aria-label="Texture origin on the map grid"
          tabIndex={0}
          className="relative cursor-move self-start overflow-hidden rounded-sm border border-border/60 bg-black/40 outline-none focus-visible:ring-1 focus-visible:ring-primary"
          style={{ width, height }}
          onMouseDown={onMouseDown}
          onKeyDown={onKeyDown}
          data-testid="origin-view"
        >
          <svg className="pointer-events-none absolute inset-0" width={width} height={height} aria-hidden>
            <rect x={X(0)} y={Y(0)} width={CELL * k} height={CELL * k} fill={ANCHOR} fillOpacity={0.22} />
          </svg>
          <canvas ref={canvas} className="pointer-events-none absolute inset-0 block" style={{ width, height, imageRendering: 'pixelated' }} />
          <svg className="pointer-events-none absolute inset-0" width={width} height={height} aria-hidden>
            <g stroke="#fff" strokeOpacity={0.3}>
              {lines.xs.map((x) => <line key={`x${x}`} x1={X(x)} x2={X(x)} y1={0} y2={height} />)}
              {lines.ys.map((y) => <line key={`y${y}`} y1={Y(y)} y2={Y(y)} x1={0} x2={width} />)}
            </g>
            <g stroke={TILE} data-testid="origin-tile">
              <rect x={X(box.x)} y={Y(box.y)} width={box.w * k} height={box.h * k} fill="none" strokeWidth={1.5} />
              <g strokeDasharray="3 3" data-testid="origin-tile-cells">
                {inner(box.w).map((x) => <line key={`x${x}`} x1={X(box.x + x)} x2={X(box.x + x)} y1={Y(box.y)} y2={Y(box.y + box.h)} />)}
                {inner(box.h).map((y) => <line key={`y${y}`} y1={Y(box.y + y)} y2={Y(box.y + y)} x1={X(box.x)} x2={X(box.x + box.w)} />)}
              </g>
            </g>
            {/* inside its cell's edge, so the tile's outline and the grid beside it stay visible */}
            <rect x={X(0) + 2.5} y={Y(0) + 2.5} width={CELL * k - 5} height={CELL * k - 5} fill="none" stroke={ANCHOR} strokeWidth={2} data-testid="origin-cell" />
            {moved && (
              <>
                <line x1={anchor.x} y1={anchor.y} x2={corner.x} y2={corner.y} stroke="#000" strokeWidth={3} strokeOpacity={0.6} />
                <line x1={anchor.x} y1={anchor.y} x2={corner.x} y2={corner.y} stroke={ANCHOR} strokeWidth={1.5} data-testid="origin-offset" />
                <circle cx={corner.x} cy={corner.y} r={3.5} fill={TILE} stroke="#000" />
              </>
            )}
            <g data-testid="origin-anchor">
              <circle cx={anchor.x} cy={anchor.y} r={5} fill="rgba(12,12,16,.82)" stroke={ANCHOR} strokeWidth={1.5} />
              <path d={`M${anchor.x - 9} ${anchor.y}h18M${anchor.x} ${anchor.y - 9}v18`} stroke={ANCHOR} strokeWidth={1.5} />
            </g>
          </svg>
        </div>
        </div>
      </div>
    </Field>
  )
}
