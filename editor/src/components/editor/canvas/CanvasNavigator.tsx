import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ChevronDown, ChevronUp, Map as MapIcon } from 'lucide-react'
import type { SceneNode } from '../../../../../shared/sceneTree'
import { drawPlan, sceneIndex } from '@/lib/sceneIndex'
import { ZoomControls } from '@/components/editor/ui/controls'
import { TILE_SIZE } from '../../../../../shared/engine/constants'
import {
  MAX_CANVAS_ZOOM,
  MIN_CANVAS_ZOOM,
  fitView,
  minimapLayout,
  sameView,
  visibleWorldRect,
  type CanvasView,
  type Size,
} from '@/hooks/editor/canvas/viewMath'
import { drawMapScenery } from '@/lib/mapScenery'
import type { SpriteAssetInfo } from '../../../../../shared/engine/types'

const MINIMAP_GROUND = '#222'
const MINIMAP_ENTITY = '#fbbf24'

const MINIMAP_MAX_W = 160
const MINIMAP_MAX_H = 120
const STORAGE_KEY = 'elementals.minimapOpen'

/** What the navigator needs from the canvas viewport hook. */
export interface ViewportHandle {
  viewStore: { subscribe: (l: () => void) => () => void; getSnapshot: () => CanvasView }
  zoomTo: (scale: number) => void
  zoomBy: (factor: number) => void
  panToWorld: (wx: number, wy: number) => void
  reset: () => void
}

interface Props {
  viewport: ViewportHandle
  /** Size of the canvas area in screen pixels. */
  dimensions: Size
  mapWidth: number
  mapHeight: number
  nodes: readonly SceneNode[]
  images: Record<string, HTMLImageElement>
  /** Sprites and pictures (by image pick key), so the minimap shows them too. */
  assets?: Record<string, SpriteAssetInfo>
}

function readOpen(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'false'
  } catch {
    return true
  }
}

/** Top-right of the canvas: the zoom slider with reset, and a minimap whose frame is the visible part of the map. */
export const CanvasNavigator = React.memo(function CanvasNavigator({
  viewport,
  dimensions,
  mapWidth,
  mapHeight,
  nodes,
  images,
  assets,
}: Props) {
  const [open, setOpen] = useState(readOpen)
  const toggle = () =>
    setOpen((o) => {
      try {
        localStorage.setItem(STORAGE_KEY, String(!o))
      } catch {
        /* storage unavailable: the choice just is not remembered */
      }
      return !o
    })

  return (
    <>
      {/* Zoom bar bottom-left, minimap (and its show/hide button) bottom-right. */}
      <div
        data-testid="canvas-zoom"
        className="absolute bottom-3 left-3 z-40 max-w-[calc(100%-6rem)]"
        onMouseDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.stopPropagation()}
      >
        <ZoomBar viewport={viewport} dimensions={dimensions} mapWidth={mapWidth} mapHeight={mapHeight} />
      </div>
      <div
        data-testid="canvas-navigator"
        className="absolute bottom-3 right-3 z-40 flex flex-col items-end gap-2"
        onMouseDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.stopPropagation()}
      >
        {open && (
          <FollowingMinimap
            viewport={viewport}
            dimensions={dimensions}
            mapWidth={mapWidth}
            mapHeight={mapHeight}
            nodes={nodes}
            images={images}
            assets={assets}
            onCenter={viewport.panToWorld}
          />
        )}
        <button
          type="button"
          className="ed-btn"
          aria-label={open ? 'Hide minimap' : 'Show minimap'}
          aria-pressed={open}
          title={open ? 'Hide the minimap' : 'Show the minimap'}
          onClick={toggle}
        >
          <MapIcon />
          {open ? <ChevronUp /> : <ChevronDown />}
        </button>
      </div>
    </>
  )
})

/** The zoom bar: re-renders when the zoom or "fitted" changes, not on every pan step (the view store's snapshot does). */
function ZoomBar({ viewport, dimensions, mapWidth, mapHeight }: { viewport: ViewportHandle; dimensions: Size; mapWidth: number; mapHeight: number }) {
  const { subscribe, getSnapshot } = viewport.viewStore
  const fit = useMemo(() => fitView(dimensions, mapWidth, mapHeight), [dimensions, mapWidth, mapHeight])
  const scale = useSyncExternalStore(subscribe, () => getSnapshot().scale)
  const fitted = useSyncExternalStore(subscribe, () => sameView(getSnapshot(), fit))
  return (
    <ZoomControls
      zoom={scale}
      minZoom={MIN_CANVAS_ZOOM}
      maxZoom={MAX_CANVAS_ZOOM}
      onZoomIn={() => viewport.zoomBy(1.25)}
      onZoomOut={() => viewport.zoomBy(1 / 1.25)}
      onZoomTo={viewport.zoomTo}
      onActualSize={() => viewport.zoomTo(1)}
      onFit={viewport.reset}
      fitted={fitted}
      fitLabel="Reset view (fit the whole map)"
    />
  )
}

/** The minimap follows every view change (its frame is the visible area). */
function FollowingMinimap({ viewport, ...props }: Omit<MinimapProps, 'view'> & { viewport: ViewportHandle }) {
  const view = useSyncExternalStore(viewport.viewStore.subscribe, viewport.viewStore.getSnapshot)
  return <Minimap view={view} {...props} />
}

interface MinimapProps {
  view: CanvasView
  dimensions: Size
  mapWidth: number
  mapHeight: number
  nodes: readonly SceneNode[]
  images: Record<string, HTMLImageElement>
  assets?: Record<string, SpriteAssetInfo>
  onCenter: (wx: number, wy: number) => void
}

function Minimap({ view, dimensions, mapWidth, mapHeight, nodes, images, assets, onCenter }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const layout = useMemo(() => minimapLayout(mapWidth, mapHeight, MINIMAP_MAX_W, MINIMAP_MAX_H), [mapWidth, mapHeight])

  // The map as the canvas shows it (tiles and sprites, through drawMapScenery) at the minimap's size, entities as amber
  // dots, redrawn shortly after the map changes (painting would otherwise redraw it on every stroke) and again while
  // pictures are still loading.
  const loaded = Object.values(images).filter((i) => i.complete && i.naturalWidth > 0).length
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const timer = setTimeout(() => {
      const canvas = canvasRef.current
      const ctx = canvas?.getContext?.('2d')
      if (!canvas || !ctx) return
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
      canvas.width = Math.max(1, Math.round(layout.width * dpr))
      canvas.height = Math.max(1, Math.round(layout.height * dpr))
      const k = canvas.width / (mapWidth * TILE_SIZE)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.fillStyle = MINIMAP_GROUND
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(k, 0, 0, k, 0, 0)
      ctx.imageSmoothingEnabled = true
      const unresolved = drawMapScenery(ctx, { width: mapWidth, nodes: nodes as SceneNode[] }, { tileImages: { get: (id) => images[id] }, assets, bleed: 1 / k, smooth: true })
      ctx.fillStyle = MINIMAP_ENTITY
      const r = Math.max(1.5 * dpr, TILE_SIZE * k * 0.3) / k
      for (const e of drawPlan(sceneIndex(nodes)).entities) {
        ctx.beginPath()
        ctx.arc(e.x, e.y - TILE_SIZE / 2, r, 0, Math.PI * 2)
        ctx.fill()
      }
      if (unresolved.length > 0 && retry < 10) setRetry((n) => n + 1)
    }, retry === 0 ? 80 : 500)
    return () => clearTimeout(timer)
  }, [mapWidth, mapHeight, nodes, images, assets, loaded, layout, retry])
  // A new map or a change starts the picture retries again.
  useEffect(() => setRetry(0), [nodes, assets])

  const centerAt = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect()
      const tx = ((e.clientX - rect.left) / rect.width) * mapWidth
      const ty = ((e.clientY - rect.top) / rect.height) * mapHeight
      onCenter(Math.min(Math.max(tx, 0), mapWidth) * TILE_SIZE, Math.min(Math.max(ty, 0), mapHeight) * TILE_SIZE)
    },
    [mapWidth, mapHeight, onCenter]
  )

  // The visible part of the map, in minimap pixels.
  const vis = visibleWorldRect(view, dimensions)
  const k = layout.scale / TILE_SIZE
  const frame = { left: vis.x * k, top: vis.y * k, width: vis.width * k, height: vis.height * k }

  return (
    <div
      role="group"
      aria-label="Minimap"
      data-testid="minimap"
      className="relative cursor-crosshair overflow-hidden rounded-md border border-border bg-background/80 shadow-lg backdrop-blur"
      style={{ width: layout.width, height: layout.height, touchAction: 'none' }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        centerAt(e)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) centerAt(e)
      }}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full"
      />
      <div
        data-testid="minimap-frame"
        className="pointer-events-none absolute border border-white bg-white/10 shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
        style={frame}
      />
    </div>
  )
}
