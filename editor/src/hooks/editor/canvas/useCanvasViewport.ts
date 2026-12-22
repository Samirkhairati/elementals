import { useState, useRef, useEffect, useCallback } from 'react'
import Konva from 'konva'
import { MapData } from '@/types/editor'
import {
  PINCH_ZOOM_SPEED,
  centerOnWorld,
  fitRect,
  stageSizeWhileResizing,
  zoomAbout,
  wheelZoomDelta,
  type CanvasView,
} from './viewMath'
import { contentRect } from '@/lib/canvasExtent'

/** How long the canvas keeps its size before the stage gets it exactly. */
const RESIZE_SETTLE_MS = 140

export interface TileCoords {
  x: number
  y: number
  rawX: number
  rawY: number
  /** Always true now (the canvas has no edge); kept for the callers. */
  isInside: boolean
  /** The tile is inside the map's bounds. */
  onMap: boolean
}

interface UseCanvasViewportOptions {
  activeMap: MapData | null
}

export function useCanvasViewport({ activeMap }: UseCanvasViewportOptions) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<Konva.Stage | null>(null)
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 })

  const isPanningRef = useRef(false)
  const lastPanPosRef = useRef({ x: 0, y: 0 })
  const activeMapRef = useRef(activeMap)
  useEffect(() => { activeMapRef.current = activeMap }, [activeMap])

  // ── View store ───────────────────────────────────────────────────────────
  // The stage is driven imperatively (no React state per pan/zoom frame). The zoom bar and the minimap read its
  // scale/position through this tiny external store, so only they re-render while the view moves.
  const viewRef = useRef<CanvasView>({ scale: 1, x: 0, y: 0 })
  const listenersRef = useRef(new Set<() => void>())
  const viewStore = useRef({
    subscribe: (l: () => void) => {
      listenersRef.current.add(l)
      return () => {
        listenersRef.current.delete(l)
      }
    },
    getSnapshot: () => viewRef.current,
  }).current

  const syncView = useCallback(() => {
    const stage = stageRef.current
    if (!stage) return
    const next: CanvasView = { scale: stage.scaleX(), x: stage.x(), y: stage.y() }
    const cur = viewRef.current
    if (next.scale === cur.scale && next.x === cur.x && next.y === cur.y) return
    viewRef.current = next
    listenersRef.current.forEach(l => l())
  }, [])

  // A pan or zoom changes x, y and the scale several times per wheel event, and a trackpad sends several events a frame:
  // the zoom bar and the minimap hear about it once per frame.
  const hasStage = !!activeMap
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    let frame = 0
    const later = () => {
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0
        syncView()
      })
    }
    const events = 'xChange.viewStore yChange.viewStore scaleXChange.viewStore scaleYChange.viewStore'
    stage.on(events, later)
    syncView()
    return () => {
      stage.off(events)
      cancelAnimationFrame(frame)
    }
  }, [hasStage, syncView])

  const applyView = useCallback((view: CanvasView) => {
    const stage = stageRef.current
    if (!stage) return
    stage.scale({ x: view.scale, y: view.scale })
    stage.position({ x: view.x, y: view.y })
    stage.batchDraw()
    syncView()
  }, [syncView])

  const currentView = useCallback((): CanvasView => {
    const stage = stageRef.current
    return stage ? { scale: stage.scaleX(), x: stage.x(), y: stage.y() } : viewRef.current
  }, [])

  // ── Auto-center Map Calculations ─────────────────────────────────────────
  /** Reset: everything the map holds (its bounds and whatever is painted or placed past them), centred. */
  const centerMap = useCallback(() => {
    const map = activeMapRef.current
    if (!stageRef.current || !map || dimensions.width <= 0 || dimensions.height <= 0) return
    applyView(fitRect(dimensions, contentRect(map)))
  }, [dimensions, applyView])

  /** Zoom to an absolute scale around the middle of the viewport. */
  const zoomTo = useCallback((scale: number) => {
    if (dimensions.width <= 0) return
    applyView(zoomAbout(currentView(), scale, dimensions.width / 2, dimensions.height / 2))
  }, [dimensions, applyView, currentView])

  const zoomBy = useCallback((factor: number) => {
    zoomTo(currentView().scale * factor)
  }, [zoomTo, currentView])

  /** Scroll so that world point (wx, wy) is in the middle of the viewport. */
  /** Moves the view by a world distance (the content moved under it, e.g. the map grew on the left): what was on screen stays there. */
  const shiftBy = useCallback((dx: number, dy: number) => {
    const view = currentView()
    applyView({ ...view, x: view.x - dx * view.scale, y: view.y - dy * view.scale })
  }, [applyView, currentView])

  const panToWorld = useCallback((wx: number, wy: number) => {
    if (dimensions.width <= 0) return
    applyView(centerOnWorld(currentView(), dimensions, wx, wy))
  }, [dimensions, applyView, currentView])

  // ── Resize Observer for Stage Dimensions ─────────────────────────────────
  // While a sidebar or the window is dragged the stage is not resized on every step (that clears and redraws the whole
  // map): it covers what is needed plus some room, clipped by the container, so most steps draw nothing. The exact size,
  // and the React render that goes with it, follow once the size rests.
  useEffect(() => {
    if (!containerRef.current) return
    const el = containerRef.current
    let settle: ReturnType<typeof setTimeout> | undefined
    let known = { width: 0, height: 0 }
    const exact = () => {
      stageRef.current?.size(known)
      setDimensions(prev => (prev.width === known.width && prev.height === known.height ? prev : known))
    }
    const updateSize = () => {
      const width = Math.floor(el.clientWidth)
      const height = Math.floor(el.clientHeight)
      if (width <= 0 || height <= 0 || (width === known.width && height === known.height)) return
      const first = known.width === 0
      known = { width, height }
      const stage = stageRef.current
      if (first || !stage) return exact()
      const next = stageSizeWhileResizing({ width: stage.width(), height: stage.height() }, known)
      if (next) stage.size(next)
      clearTimeout(settle)
      settle = setTimeout(exact, RESIZE_SETTLE_MS)
    }
    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(el)
    return () => {
      clearTimeout(settle)
      observer.disconnect()
    }
  }, [])

  // ── Auto-center Active Map on Initial Load or Switch ─────────────────────
  const centeredMapKeyRef = useRef<string | null>(null)
  useEffect(() => {
    if (!activeMap || !stageRef.current) return
    const mapKey = `${activeMap.folderPath || ''}/${activeMap.fileName}`
    if (dimensions.width > 0 && dimensions.height > 0) {
      if (centeredMapKeyRef.current !== mapKey) {
        centeredMapKeyRef.current = mapKey
        centerMap()
      }
    }
  }, [activeMap, dimensions, centerMap])

  const isZoomingRef = useRef(false)
  const zoomTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    return () => {
      if (zoomTimeoutRef.current) clearTimeout(zoomTimeoutRef.current)
    }
  }, [])

  // ── Trackpad Pan & Cursor-Centered Exponential Zoom ──────────────────────
  const handleWheel = useCallback((e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault()
    const stage = stageRef.current
    if (!stage) return

    // Ctrl/Cmd is set on pinch-to-zoom gestures (macOS) and Ctrl/Cmd + mouse wheel
    if (e.evt.ctrlKey || e.evt.metaKey) {
      const oldScale = stage.scaleX()
      const pointer = stage.getPointerPosition()
      if (!pointer) return

      // A pinch sends small deltas many times a second and follows the fingers (about as fast as the event editor's
      // zoom); a wheel notch (100+) is capped to one even step.
      const factor = Math.exp(-wheelZoomDelta(e.evt) * PINCH_ZOOM_SPEED)
      const next = zoomAbout({ scale: oldScale, x: stage.x(), y: stage.y() }, oldScale * factor, pointer.x, pointer.y)

      isZoomingRef.current = true
      stage.scale({ x: next.scale, y: next.scale })
      stage.position({ x: next.x, y: next.y })
      stage.batchDraw()

      if (zoomTimeoutRef.current) clearTimeout(zoomTimeoutRef.current)
      zoomTimeoutRef.current = setTimeout(() => {
        isZoomingRef.current = false
      }, 100)
    } else {
      // Direct 1:1 Pixel Panning with Trackpad 2-finger scroll or Mouse Wheel
      const currentPos = stage.position()
      stage.position({
        x: currentPos.x - e.evt.deltaX,
        y: currentPos.y - e.evt.deltaY,
      })
      stage.batchDraw()
    }
  }, [])

  // ── Panning Handlers ─────────────────────────────────────────────────────
  const startPan = useCallback((clientX: number, clientY: number) => {
    isPanningRef.current = true
    lastPanPosRef.current.x = clientX
    lastPanPosRef.current.y = clientY
  }, [])

  const movePan = useCallback((clientX: number, clientY: number) => {
    if (!isPanningRef.current || !stageRef.current) return
    const stage = stageRef.current
    const dx = clientX - lastPanPosRef.current.x
    const dy = clientY - lastPanPosRef.current.y
    lastPanPosRef.current.x = clientX
    lastPanPosRef.current.y = clientY
    stage.position({ x: stage.x() + dx, y: stage.y() + dy })
    stage.batchDraw()
  }, [])

  const endPan = useCallback(() => {
    isPanningRef.current = false
  }, [])

  // ── Coordinate Translation: Pointer -> Grid Tile ─────────────────────────
  // `cell`: the size of the active layer's cells, which `x`, `y` count (raw and `onMap` are always the map's 32 px tiles).
  const getTileCoordsFromPointer = useCallback((cell = 32): TileCoords | null => {
    const stage = stageRef.current
    const map = activeMapRef.current
    if (!stage || !map) return null
    const pointer = stage.getPointerPosition()
    if (!pointer) return null

    const scaleX = stage.scaleX() || 1
    const scaleY = stage.scaleY() || 1
    const localX = (pointer.x - stage.x()) / scaleX
    const localY = (pointer.y - stage.y()) / scaleY

    // The canvas has no edge (docs/scenes-and-maps-plan.md phase 3): every tile is one the tools may work on; what a layer
    // cannot hold (map cells past the map) the paint operations leave alone.
    const rawX = Math.floor(localX / 32)
    const rawY = Math.floor(localY / 32)
    const onMap = rawX >= 0 && rawX < map.width && rawY >= 0 && rawY < map.height

    return { x: Math.floor(localX / cell), y: Math.floor(localY / cell), rawX, rawY, isInside: true, onMap }
  }, [])

  return {
    containerRef,
    stageRef,
    dimensions,
    isPanningRef,
    isZoomingRef,
    handleWheel,
    startPan,
    movePan,
    endPan,
    getTileCoordsFromPointer,
    centerMap,
    viewStore,
    zoomTo,
    zoomBy,
    panToWorld,
    shiftBy,
  }
}
