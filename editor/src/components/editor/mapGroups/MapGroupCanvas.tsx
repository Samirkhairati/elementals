// The layout of one map group (docs/maps.md "Map groups and connections"): every map of the group drawn small at its place,
// its name above it. Drag a map to move it (whole tiles; it snaps onto a neighbour's edge within a tile); drag a level in
// from the list to add it; right-click for Open map / Remove from group. Bars mark where two maps connect, a red frame a
// map that overlaps another. The wheel pans, Ctrl/Cmd + wheel (a pinch) zooms around the pointer, dragging the empty
// background (or with the middle button anywhere) pans.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink, Minus } from 'lucide-react'
import type { PlacedMap } from '../../../../../shared/mapGroups'
import type { SceneEntry } from '../../../../../shared/scenes'
import type { SpriteAssetInfo } from '../../../../../shared/engine/types'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { connectionBars, groupBounds, overlappingIds, snapMove } from '@/lib/mapGroupLayout'
import { trackWindowDrag, trackWindowPan } from '@/lib/windowDrag'
import { wheelZoom } from '@/hooks/usePanZoom'
import { cn } from '@/lib/utils'
import { LevelThumb } from './LevelThumb'

/** CSS pixels per tile at zoom 1. */
export const UNIT = 16
/** The drag data type of a level dragged in from the list (its scene id). */
export const LEVEL_DRAG_TYPE = 'application/x-elementals-level'

const MIN_ZOOM = 0.05
const MAX_ZOOM = 6

interface View {
  zoom: number
  x: number
  y: number
}

/** The view that shows the whole box (tiles) in a `w` x `h` pane, with a margin. */
export function fitView(box: { x: number; y: number; width: number; height: number } | null, w: number, h: number): View {
  if (!box || w <= 0 || h <= 0) return { zoom: 1, x: 40, y: 40 }
  const margin = 48
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min((w - margin * 2) / (box.width * UNIT), (h - margin * 2) / (box.height * UNIT))))
  return { zoom, x: w / 2 - (box.x + box.width / 2) * UNIT * zoom, y: h / 2 - (box.y + box.height / 2) * UNIT * zoom }
}

export function MapGroupCanvas({
  group,
  placed,
  entries,
  selected,
  images,
  assets,
  onSelect,
  onMove,
  onDropLevel,
  onOpen,
  onRemove,
  fitKey,
}: {
  group: string
  /** Every placed map of the project (the group's are drawn). */
  placed: readonly PlacedMap[]
  /** The scene library, for the levels' files. */
  entries: readonly SceneEntry[]
  selected: string | null
  images: Record<string, HTMLImageElement>
  assets: Record<string, SpriteAssetInfo>
  onSelect: (id: string | null) => void
  onMove: (id: string, x: number, y: number) => void
  /** A level dropped from the list, its top-left at tile (x, y). */
  onDropLevel: (id: string, x: number, y: number) => void
  onOpen: (id: string) => void
  onRemove: (id: string) => void
  /** The view fits the group again whenever this changes (another group, the Fit button). */
  fitKey: string
}) {
  const pane = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>({ zoom: 1, x: 40, y: 40 })
  const viewRef = useRef(view)
  viewRef.current = view
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null)
  const maps = useMemo(() => placed.filter((m) => m.group === group), [placed, group])
  const files = useMemo(() => new Map(entries.map((e) => [e.id, e] as const)), [entries])
  const bars = useMemo(() => connectionBars(placed, group), [placed, group])
  const overlaps = useMemo(() => overlappingIds(placed, group), [placed, group])

  // Fit the group when it changes (or Fit is pressed); a map moved inside it keeps the view.
  const boundsRef = useRef(groupBounds(placed, group))
  boundsRef.current = groupBounds(placed, group)
  useLayoutEffect(() => {
    const el = pane.current
    if (!el) return
    setView(fitView(boundsRef.current, el.clientWidth, el.clientHeight))
  }, [fitKey])

  /** The tile under a pointer position (fractional). */
  const tileAt = useCallback((clientX: number, clientY: number) => {
    const rect = pane.current?.getBoundingClientRect()
    const v = viewRef.current
    if (!rect) return { x: 0, y: 0 }
    return { x: (clientX - rect.left - v.x) / (UNIT * v.zoom), y: (clientY - rect.top - v.y) / (UNIT * v.zoom) }
  }, [])

  // Wheel: pan, or zoom around the pointer with Ctrl/Cmd (a trackpad pinch). Not passive, so the page does not scroll.
  useEffect(() => {
    const el = pane.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const v = viewRef.current
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect()
        const px = e.clientX - rect.left
        const py = e.clientY - rect.top
        const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, wheelZoom(v.zoom, e.deltaY * 3)))
        const k = zoom / v.zoom
        setView({ zoom, x: px - (px - v.x) * k, y: py - (py - v.y) * k })
      } else setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  /** Pans while the button is held; a click on the empty background (no move) clears the selection. */
  const pan = (e: React.MouseEvent) => {
    const button = e.button
    let moved = false
    trackWindowPan(
      e,
      (dx, dy) => {
        moved = true
        setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }))
      },
      {
        endButton: button,
        onEnd: () => {
          if (!moved && button === 0) onSelect(null)
        },
      },
    )
  }

  const startMapDrag = (e: React.MouseEvent, m: PlacedMap) => {
    if (e.button === 1) return pan(e)
    if (e.button !== 0) return
    e.stopPropagation()
    onSelect(m.map)
    const sx = e.clientX
    const sy = e.clientY
    let at = { x: m.x, y: m.y }
    trackWindowDrag({
      move: (ev) => {
        const z = UNIT * viewRef.current.zoom
        const raw = { x: m.x + Math.round((ev.clientX - sx) / z), y: m.y + Math.round((ev.clientY - sy) / z) }
        at = snapMove(m, raw.x, raw.y, maps)
        setDrag({ id: m.map, ...at })
      },
      up: () => {
        setDrag(null)
        if (at.x !== m.x || at.y !== m.y) onMove(m.map, at.x, at.y)
      },
    })
  }

  return (
    <div
      ref={pane}
      className="relative min-h-0 flex-1 cursor-grab overflow-hidden bg-[#0e1013] active:cursor-grabbing"
      style={{ backgroundImage: `radial-gradient(circle, rgba(255,255,255,0.08) 1px, transparent 1px)`, backgroundSize: `${UNIT * view.zoom * 4}px ${UNIT * view.zoom * 4}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
      onMouseDown={(e) => (e.button === 0 || e.button === 1) && pan(e)}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(LEVEL_DRAG_TYPE)) {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
        }
      }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(LEVEL_DRAG_TYPE)
        if (!id) return
        e.preventDefault()
        const t = tileAt(e.clientX, e.clientY)
        onDropLevel(id, Math.round(t.x), Math.round(t.y))
      }}
      data-testid="map-group-canvas"
    >
      <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
        {maps.map((m) => {
          const at = drag?.id === m.map ? drag : m
          const entry = files.get(m.map)
          const isSel = selected === m.map
          return (
            <ContextMenu key={m.map}>
              <ContextMenuTrigger asChild>
                <div
                  className={cn('absolute cursor-move', isSel ? 'z-10' : '')}
                  style={{ left: at.x * UNIT, top: at.y * UNIT, width: m.width * UNIT, height: m.height * UNIT }}
                  onMouseDown={(e) => startMapDrag(e, m)}
                  onDoubleClick={() => onOpen(m.map)}
                  data-testid={`group-map-${m.map}`}
                  data-x={at.x}
                  data-y={at.y}
                  title={`${entry?.name ?? m.map} · ${m.width} × ${m.height} tiles at (${at.x}, ${at.y})`}
                >
                  {entry && <LevelThumb id={m.map} file={entry.file} images={images} assets={assets} />}
                  <div
                    className={cn('pointer-events-none absolute inset-0', overlaps.has(m.map) ? 'outline-red-500' : isSel ? 'outline-primary' : 'outline-white/25')}
                    style={{ outlineStyle: 'solid', outlineWidth: (isSel || overlaps.has(m.map) ? 2 : 1) / view.zoom }}
                  />
                  <div
                    className={cn('pointer-events-none absolute left-0 top-0 max-w-full truncate rounded-br bg-black/65 font-medium', isSel ? 'text-primary' : 'text-white/90')}
                    style={{ fontSize: 11 / view.zoom, lineHeight: 1.4, padding: `${1 / view.zoom}px ${4 / view.zoom}px` }}
                  >
                    {entry?.name ?? m.map}
                  </div>
                </div>
              </ContextMenuTrigger>
              <ContextMenuContent>
                <ContextMenuItem onClick={() => onOpen(m.map)}>
                  <ExternalLink />
                  Open map
                </ContextMenuItem>
                <ContextMenuItem onClick={() => onRemove(m.map)}>
                  <Minus />
                  Remove from group
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          )
        })}
        {!drag &&
          bars.map((b) => (
            <div
              key={`${b.a}|${b.b}|${b.vertical}|${b.x}|${b.y}`}
              className="pointer-events-none absolute z-20 rounded-full bg-emerald-400"
              title={`${b.a} ↔ ${b.b}`}
              style={
                b.vertical
                  ? { left: b.x * UNIT - 2 / view.zoom, top: b.y * UNIT, width: 4 / view.zoom, height: b.length * UNIT }
                  : { left: b.x * UNIT, top: b.y * UNIT - 2 / view.zoom, width: b.length * UNIT, height: 4 / view.zoom }
              }
              data-testid="connection-bar"
            />
          ))}
      </div>
    </div>
  )
}
