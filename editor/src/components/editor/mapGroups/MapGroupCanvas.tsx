// The layout of one map group (docs/maps.md "Map groups and connections"): every map of the group drawn small at its place,
// its name in its corner. Click picks a map (Shift / Ctrl / Cmd adds to the pick), dragging the empty background draws a box
// that picks every map it touches, dragging a picked map moves all the picked ones (whole tiles; their box snaps onto a
// neighbour's edge within a tile) and shows the connections they would make as they go. A level dragged in from the list
// shows where it will land. Right-click for Open map / Play / Move to group / Remove. Bars mark where two maps connect, a red
// frame a map that overlaps another, an amber one a map that connects to nothing. The wheel pans, Ctrl/Cmd + wheel (a
// pinch) zooms around the pointer, Space or the middle button + drag pans.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRightLeft, ExternalLink, Minus, Play } from 'lucide-react'
import type { PlacedMap } from '../../../../../shared/mapGroups'
import type { SceneEntry } from '../../../../../shared/scenes'
import type { SpriteAssetInfo } from '../../../../../shared/engine/types'
import { TILE_SIZE } from '../../../../../shared/engine/constants'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { ZoomControls } from '@/components/editor/ui/controls'
import { connectionBars, groupBounds, isolatedIds, mapsInRect, movedBy, overlappingIds, snapMove, snapSelection } from '@/lib/mapGroupLayout'
import { trackWindowDrag, trackWindowPan } from '@/lib/windowDrag'
import { cn } from '@/lib/utils'
import { LevelThumb } from './LevelThumb'

/** CSS pixels per tile at zoom 1 (100% = the map's own pixels). */
export const UNIT = TILE_SIZE
/** The drag data type of a level dragged in from the list (its scene id). */
export const LEVEL_DRAG_TYPE = 'application/x-elementals-level'

const MIN_ZOOM = 0.02
const MAX_ZOOM = 4
const STEP = 1.25
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))

// The level being dragged in from the list: a drag over the canvas cannot read the drag's data, only its types, so the list
// says here which level it is (and its size), for the ghost that shows where it will land.
let draggedLevel: { id: string; width: number; height: number } | null = null
export function setDraggedLevel(level: { id: string; width: number; height: number } | null): void {
  draggedLevel = level
}

interface View {
  zoom: number
  x: number
  y: number
}

type Box = { x: number; y: number; width: number; height: number }

/** The view that shows the whole box (tiles) in a `w` x `h` pane, with a margin. */
export function fitView(box: Box | null, w: number, h: number): View {
  if (!box || w <= 0 || h <= 0) return { zoom: 0.5, x: 40, y: 40 }
  const margin = 48
  const zoom = clampZoom(Math.min(1, (w - margin * 2) / (box.width * UNIT), (h - margin * 2) / (box.height * UNIT)))
  return { zoom, x: w / 2 - (box.x + box.width / 2) * UNIT * zoom, y: h / 2 - (box.y + box.height / 2) * UNIT * zoom }
}

/** How a click changes the pick: replace it, or add / take away the map (Shift / Ctrl / Cmd). */
export type PickMode = 'set' | 'toggle' | 'add'

export interface MapGroupCanvasProps {
  group: string
  /** Every placed map of the project (the group's are drawn). */
  placed: readonly PlacedMap[]
  /** The scene library, for the levels' files. */
  entries: readonly SceneEntry[]
  selected: ReadonlySet<string>
  /** A map hovered in the list: outlined. */
  hovered: string | null
  images: Record<string, HTMLImageElement>
  assets: Record<string, SpriteAssetInfo>
  /** The other groups, for Move to group. */
  groups: readonly { id: string; name: string }[]
  onSelect: (ids: string[], mode: PickMode) => void
  onHover: (id: string | null) => void
  /** The maps moved by (dx, dy) tiles. */
  onMove: (ids: string[], dx: number, dy: number) => void
  /** A level dropped from the list, its top-left at tile (x, y) (snapped already). */
  onDropLevel: (id: string, x: number, y: number) => void
  onOpen: (id: string) => void
  onPlay: (id: string) => void
  onRemove: (ids: string[]) => void
  onMoveToGroup: (ids: string[], group: string) => void
  /** The view fits the group again whenever this changes (another group, the Fit button). */
  fitKey: string
  /** Brings a map into view when this changes (picked in the list). */
  reveal: { id: string; n: number } | null
}

export function MapGroupCanvas({
  group,
  placed,
  entries,
  selected,
  hovered,
  images,
  assets,
  groups,
  onSelect,
  onHover,
  onMove,
  onDropLevel,
  onOpen,
  onPlay,
  onRemove,
  onMoveToGroup,
  fitKey,
  reveal,
}: MapGroupCanvasProps) {
  const pane = useRef<HTMLDivElement>(null)
  const [view, setViewState] = useState<View>({ zoom: 0.5, x: 40, y: 40 })
  const viewRef = useRef(view)
  viewRef.current = view
  /** The author moved the view: a resize no longer fits it again. */
  const touched = useRef(false)
  const [fitted, setFitted] = useState(true)
  const setView = useCallback((next: View | ((v: View) => View)) => {
    touched.current = true
    setFitted(false)
    setViewState(next)
  }, [])
  const [drag, setDrag] = useState<{ ids: ReadonlySet<string>; dx: number; dy: number } | null>(null)
  const [marquee, setMarquee] = useState<Box | null>(null)
  const [ghost, setGhost] = useState<(Box & { id: string }) | null>(null)
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)
  const [panning, setPanning] = useState(false)
  const space = useRef(false)

  // While a drag moves maps, what is drawn (bars, overlaps) is the layout they would make.
  const shown = useMemo(() => (drag ? movedBy(placed, drag.ids, drag.dx, drag.dy) : placed), [placed, drag])
  const maps = useMemo(() => shown.filter((m) => m.group === group), [shown, group])
  const files = useMemo(() => new Map(entries.map((e) => [e.id, e] as const)), [entries])
  const bars = useMemo(() => connectionBars(shown, group), [shown, group])
  const overlaps = useMemo(() => overlappingIds(shown, group), [shown, group])
  const isolated = useMemo(() => isolatedIds(shown, group), [shown, group])

  const boundsRef = useRef(groupBounds(placed, group))
  boundsRef.current = groupBounds(placed, group)
  const fit = useCallback(() => {
    const el = pane.current
    if (!el) return
    touched.current = false
    setFitted(true)
    setViewState(fitView(boundsRef.current, el.clientWidth, el.clientHeight))
  }, [])
  // Fit the group when it changes (or Fit is pressed); a map moved inside it keeps the view.
  useLayoutEffect(fit, [fitKey, fit])
  // Until the author moves the view, it keeps fitting the pane (the page laid out late, the window resized).
  useEffect(() => {
    const el = pane.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      if (!touched.current) fit()
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [fit])

  // A map picked in the list comes into view (centred; zoomed out if it does not fit).
  useEffect(() => {
    const el = pane.current
    const m = reveal && placed.find((p) => p.map === reveal.id && p.group === group)
    if (!el || !m) return
    const v = viewRef.current
    const w = el.clientWidth
    const h = el.clientHeight
    const left = v.x + m.x * UNIT * v.zoom
    const top = v.y + m.y * UNIT * v.zoom
    const inside = left >= 0 && top >= 0 && left + m.width * UNIT * v.zoom <= w && top + m.height * UNIT * v.zoom <= h
    if (inside) return
    const zoom = Math.min(v.zoom, fitView(m, w, h).zoom)
    setView({ zoom, x: w / 2 - (m.x + m.width / 2) * UNIT * zoom, y: h / 2 - (m.y + m.height / 2) * UNIT * zoom })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new request moves the view
  }, [reveal])

  /** The tile under a pointer position (fractional). */
  const tileAt = useCallback((clientX: number, clientY: number) => {
    const rect = pane.current?.getBoundingClientRect()
    const v = viewRef.current
    if (!rect) return { x: 0, y: 0 }
    return { x: (clientX - rect.left - v.x) / (UNIT * v.zoom), y: (clientY - rect.top - v.y) / (UNIT * v.zoom) }
  }, [])

  /** Zooms to `zoom` around a point of the pane (its middle by default). */
  const zoomTo = useCallback(
    (zoom: number, at?: { x: number; y: number }) => {
      const el = pane.current
      const v = viewRef.current
      const px = at?.x ?? (el ? el.clientWidth / 2 : 0)
      const py = at?.y ?? (el ? el.clientHeight / 2 : 0)
      const z = clampZoom(zoom)
      const k = z / v.zoom
      setView({ zoom: z, x: px - (px - v.x) * k, y: py - (py - v.y) * k })
    },
    [setView],
  )

  // Wheel: pan, or zoom around the pointer with Ctrl/Cmd (a trackpad pinch). Not passive, so the page does not scroll.
  useEffect(() => {
    const el = pane.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const v = viewRef.current
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect()
        zoomTo(v.zoom * Math.exp(-e.deltaY * 0.01), { x: e.clientX - rect.left, y: e.clientY - rect.top })
      } else setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomTo, setView])

  // Space held = pan with the left button (like the map canvas's Hand).
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !typing(e.target) && pane.current?.offsetParent) {
        space.current = true
        setPanning(true)
        e.preventDefault()
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        space.current = false
        setPanning(false)
      }
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  const pan = (e: React.MouseEvent) => {
    setPanning(true)
    trackWindowPan(e, (dx, dy) => setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy })), {
      endButton: e.button,
      onEnd: () => setPanning(space.current),
    })
  }

  /** The background: Space / middle button pans, the left button draws a pick box (a click without a move clears the pick). */
  const onBackgroundDown = (e: React.MouseEvent) => {
    if (e.button === 1 || (e.button === 0 && space.current)) return pan(e)
    if (e.button !== 0) return
    const add = e.shiftKey || e.ctrlKey || e.metaKey
    const start = tileAt(e.clientX, e.clientY)
    let box: Box | null = null
    trackWindowDrag({
      move: (ev) => {
        const t = tileAt(ev.clientX, ev.clientY)
        box = { x: Math.min(start.x, t.x), y: Math.min(start.y, t.y), width: Math.abs(t.x - start.x), height: Math.abs(t.y - start.y) }
        setMarquee(box)
      },
      up: () => {
        setMarquee(null)
        const hit = box && box.width * box.height > 0 ? mapsInRect(placed, group, box) : []
        if (hit.length > 0) onSelect(hit, add ? 'add' : 'set')
        else if (!add) onSelect([], 'set')
      },
    })
  }

  const startMapDrag = (e: React.MouseEvent, m: PlacedMap) => {
    if (e.button === 1 || (e.button === 0 && space.current)) return pan(e)
    if (e.button !== 0) return
    e.stopPropagation()
    const mod = e.shiftKey || e.ctrlKey || e.metaKey
    if (mod) return onSelect([m.map], 'toggle')
    // dragging a picked map moves every picked one; another map is picked alone first
    const ids = selected.has(m.map) ? new Set(selected) : new Set([m.map])
    if (!selected.has(m.map)) onSelect([m.map], 'set')
    const sx = e.clientX
    const sy = e.clientY
    let delta = { dx: 0, dy: 0 }
    trackWindowDrag({
      move: (ev) => {
        const z = UNIT * viewRef.current.zoom
        delta = snapSelection(placed, ids, Math.round((ev.clientX - sx) / z), Math.round((ev.clientY - sy) / z))
        setDrag({ ids, ...delta })
      },
      up: () => {
        setDrag(null)
        if (delta.dx !== 0 || delta.dy !== 0) onMove([...ids], delta.dx, delta.dy)
      },
    })
  }

  /** Where a level dragged in from the list would land: its top-left under the pointer's tile, snapped onto its neighbours. */
  const ghostAt = (clientX: number, clientY: number) => {
    if (!draggedLevel) return null
    const t = tileAt(clientX, clientY)
    const me: PlacedMap = { map: draggedLevel.id, group, x: 0, y: 0, width: draggedLevel.width, height: draggedLevel.height }
    const at = snapMove(me, Math.round(t.x - draggedLevel.width / 2), Math.round(t.y - draggedLevel.height / 2), placed.filter((p) => p.map !== me.map))
    return { id: me.map, ...at, width: me.width, height: me.height }
  }

  const scale = UNIT * view.zoom
  const hair = 1 / view.zoom
  const selection = [...selected]
  const otherGroups = groups.filter((g) => g.id !== group)
  const grid = scale * 4 >= 8 ? scale * 4 : scale * 16

  return (
    <div
      ref={pane}
      className={cn('relative min-h-0 flex-1 overflow-hidden bg-[#0e1013]', panning ? 'cursor-grab active:cursor-grabbing' : 'cursor-default')}
      style={{ backgroundImage: `radial-gradient(circle, rgba(255,255,255,0.08) 1px, transparent 1px)`, backgroundSize: `${grid}px ${grid}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
      onMouseDown={onBackgroundDown}
      onMouseMove={(e) => {
        const t = tileAt(e.clientX, e.clientY)
        setPointer({ x: Math.floor(t.x), y: Math.floor(t.y) })
      }}
      onMouseLeave={() => setPointer(null)}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(LEVEL_DRAG_TYPE)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        const g = ghostAt(e.clientX, e.clientY)
        setGhost((old) => (g && old && old.x === g.x && old.y === g.y && old.id === g.id ? old : g))
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setGhost(null)
      }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(LEVEL_DRAG_TYPE)
        setGhost(null)
        if (!id) return
        e.preventDefault()
        const g = ghostAt(e.clientX, e.clientY)
        if (g && g.id === id) onDropLevel(id, g.x, g.y)
        else {
          const t = tileAt(e.clientX, e.clientY)
          onDropLevel(id, Math.round(t.x), Math.round(t.y))
        }
      }}
      data-testid="map-group-canvas"
    >
      <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
        {/* the group's origin, tile (0, 0) */}
        <div className="pointer-events-none absolute bg-white/20" style={{ left: -12 * hair, top: 0, width: 24 * hair, height: hair }} />
        <div className="pointer-events-none absolute bg-white/20" style={{ left: 0, top: -12 * hair, width: hair, height: 24 * hair }} />
        {maps.map((m) => {
          const entry = files.get(m.map)
          const isSel = selected.has(m.map)
          const frame = overlaps.has(m.map) ? 'outline-red-500' : isSel ? 'outline-primary' : isolated.has(m.map) ? 'outline-amber-400/80' : hovered === m.map ? 'outline-white/70' : 'outline-white/25'
          const thick = isSel || overlaps.has(m.map) || hovered === m.map
          return (
            <ContextMenu key={m.map}>
              <ContextMenuTrigger asChild>
                <div
                  className={cn('group/map absolute', panning ? '' : 'cursor-move', isSel && 'z-10', drag?.ids.has(m.map) && 'opacity-90')}
                  style={{ left: m.x * UNIT, top: m.y * UNIT, width: m.width * UNIT, height: m.height * UNIT, boxShadow: isSel ? `0 0 0 ${4 * hair}px rgba(0,0,0,0.35)` : undefined }}
                  onMouseDown={(e) => startMapDrag(e, m)}
                  onContextMenu={() => {
                    if (!selected.has(m.map)) onSelect([m.map], 'set')
                  }}
                  onMouseEnter={() => onHover(m.map)}
                  onMouseLeave={() => onHover(null)}
                  onDoubleClick={() => onOpen(m.map)}
                  data-testid={`group-map-${m.map}`}
                  data-x={m.x}
                  data-y={m.y}
                  data-selected={isSel ? 'true' : undefined}
                  title={`${entry?.name ?? m.map} · ${m.width} × ${m.height} tiles at (${m.x}, ${m.y})${isolated.has(m.map) ? ' · connects to no other map' : ''}`}
                >
                  {entry && <LevelThumb id={m.map} file={entry.file} images={images} assets={assets} />}
                  <div className={cn('pointer-events-none absolute inset-0', frame)} style={{ outlineStyle: 'solid', outlineWidth: (thick ? 2 : 1) * hair }} />
                  <div
                    className={cn('pointer-events-none absolute left-0 top-0 flex max-w-full items-baseline gap-[0.4em] overflow-hidden whitespace-nowrap rounded-br bg-black/70 font-medium', isSel ? 'text-primary' : 'text-white/90')}
                    style={{ fontSize: 11 * hair, lineHeight: 1.4, padding: `${hair}px ${5 * hair}px ${hair}px ${4 * hair}px`, width: 'max-content' }}
                  >
                    <span className="min-w-0 truncate">{entry?.name ?? m.map}</span>
                    {(isSel || drag?.ids.has(m.map)) && <span className="ed-mono shrink-0 text-white/60">{`${m.x}, ${m.y}`}</span>}
                  </div>
                </div>
              </ContextMenuTrigger>
              <ContextMenuContent>
                <ContextMenuItem onClick={() => onOpen(m.map)}>
                  <ExternalLink />
                  Open map
                </ContextMenuItem>
                <ContextMenuItem onClick={() => onPlay(m.map)}>
                  <Play />
                  Play from here
                </ContextMenuItem>
                <ContextMenuSeparator />
                {otherGroups.length > 0 && (
                  <ContextMenuSub>
                    <ContextMenuSubTrigger>
                      <ArrowRightLeft />
                      {selection.length > 1 ? `Move ${selection.length} maps to group` : 'Move to group'}
                    </ContextMenuSubTrigger>
                    <ContextMenuSubContent>
                      {otherGroups.map((g) => (
                        <ContextMenuItem key={g.id} onClick={() => onMoveToGroup(selected.has(m.map) ? selection : [m.map], g.id)}>
                          {g.name}
                        </ContextMenuItem>
                      ))}
                    </ContextMenuSubContent>
                  </ContextMenuSub>
                )}
                <ContextMenuItem onClick={() => onRemove(selected.has(m.map) ? selection : [m.map])}>
                  <Minus />
                  {selected.has(m.map) && selection.length > 1 ? `Remove ${selection.length} maps from group` : 'Remove from group'}
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          )
        })}
        {bars.map((b) => (
          <div
            key={`${b.a}|${b.b}|${b.vertical}|${b.x}|${b.y}`}
            className="pointer-events-none absolute z-20 rounded-full bg-emerald-400 shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
            title={`${b.a} ↔ ${b.b}`}
            style={
              b.vertical
                ? { left: b.x * UNIT - 2 * hair, top: b.y * UNIT, width: 4 * hair, height: b.length * UNIT }
                : { left: b.x * UNIT, top: b.y * UNIT - 2 * hair, width: b.length * UNIT, height: 4 * hair }
            }
            data-testid="connection-bar"
          />
        ))}
        {ghost && (
          <div
            className="pointer-events-none absolute z-30 border-dashed border-primary bg-primary/15"
            style={{ left: ghost.x * UNIT, top: ghost.y * UNIT, width: ghost.width * UNIT, height: ghost.height * UNIT, borderWidth: 2 * hair }}
            data-testid="drop-ghost"
          />
        )}
        {marquee && (
          <div
            className="pointer-events-none absolute z-30 border-primary bg-primary/10"
            style={{ left: marquee.x * UNIT, top: marquee.y * UNIT, width: marquee.width * UNIT, height: marquee.height * UNIT, borderWidth: hair }}
            data-testid="pick-box"
          />
        )}
      </div>
      {maps.length === 0 && !ghost && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-ed-body text-muted-foreground">Drag maps here from the list on the left.</div>
      )}
      <ZoomControls
        className="absolute bottom-3 left-3"
        zoom={view.zoom}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        onZoomIn={() => zoomTo(view.zoom * STEP)}
        onZoomOut={() => zoomTo(view.zoom / STEP)}
        onZoomTo={(z) => zoomTo(z)}
        onActualSize={() => zoomTo(1)}
        onFit={fit}
        fitted={fitted}
        fitLabel="Show the whole group (F)"
      />
      <div className="ed-mono pointer-events-none absolute bottom-3 right-3 rounded-md border border-border bg-background/80 px-2 py-1 text-ed-label text-muted-foreground backdrop-blur" data-testid="pointer-tile">
        {drag ? `${drag.dx >= 0 ? '+' : ''}${drag.dx}, ${drag.dy >= 0 ? '+' : ''}${drag.dy} tiles` : pointer ? `tile ${pointer.x}, ${pointer.y}` : 'tile –'}
      </div>
    </div>
  )
}
