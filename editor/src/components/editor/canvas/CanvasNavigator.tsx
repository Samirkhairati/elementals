import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ChevronDown, ChevronUp, Map as MapIcon } from 'lucide-react'
import type { SceneNode } from '../../../../../shared/sceneTree'
import { drawPlan, sceneIndex } from '@/lib/sceneIndex'
import { ZoomControls } from '@/components/editor/ui/controls'
import { TILE_SIZE } from '../../../../../shared/engine/constants'
import {
  MAX_CANVAS_ZOOM,
  MIN_CANVAS_ZOOM,
  fitRect,
  minimapLayout,
  sameView,
  visibleWorldRect,
  type CanvasView,
  type Size,
} from '@/hooks/editor/canvas/viewMath'
import { drawMapScenery } from '@/lib/mapScenery'
import type { PixelRect } from '@/lib/canvasExtent'
import type { SpriteAssetInfo } from '../../../../../shared/engine/types'

const MINIMAP_GROUND = '#222'
/** Past the map's bounds (the canvas around the map). */
const MINIMAP_OUTSIDE = '#161616'
const MINIMAP_BOUNDS = 'rgba(255, 255, 255, 0.45)'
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
  /** Everything the map holds, in map pixels (it may reach past the map's bounds): what reset fits and the minimap shows. */
  content: PixelRect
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
  content,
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
        <ZoomBar viewport={viewport} dimensions={dimensions} content={content} />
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
            content={content}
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
function ZoomBar({ viewport, dimensions, content }: { viewport: ViewportHandle; dimensions: Size; content: PixelRect }) {
  const { subscribe, getSnapshot } = viewport.viewStore
  const fit = useMemo(() => fitRect(dimensions, content), [dimensions, content])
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
  content: PixelRect
  nodes: readonly SceneNode[]
  images: Record<string, HTMLImageElement>
  assets?: Record<string, SpriteAssetInfo>
  onCenter: (wx: number, wy: number) => void
}

function Minimap({ view, dimensions, mapWidth, mapHeight, content, nodes, images, assets, onCenter }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // Everything the map holds (the canvas has no edge), the map's bounds outlined in it.
  const layout = useMemo(() => minimapLayout(content.width / TILE_SIZE, content.height / TILE_SIZE, MINIMAP_MAX_W, MINIMAP_MAX_H), [content])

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
      const k = canvas.width / Math.max(1, content.width)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.fillStyle = MINIMAP_OUTSIDE
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(k, 0, 0, k, -content.x * k, -content.y * k)
      ctx.fillStyle = MINIMAP_GROUND
      ctx.fillRect(0, 0, mapWidth * TILE_SIZE, mapHeight * TILE_SIZE)
      ctx.imageSmoothingEnabled = true
      let plantsLoading = false
      const unresolved = drawMapScenery(ctx, { width: mapWidth, height: mapHeight, nodes: nodes as SceneNode[] }, { tileImages: { get: (id) => images[id] }, assets, bleed: 1 / k, smooth: true, onPlantsLoading: () => (plantsLoading = true) })
      ctx.fillStyle = MINIMAP_ENTITY
      const r = Math.max(1.5 * dpr, TILE_SIZE * k * 0.3) / k
      for (const e of drawPlan(sceneIndex(nodes)).entities) {
        ctx.beginPath()
        ctx.arc(e.x, e.y - TILE_SIZE / 2, r, 0, Math.PI * 2)
        ctx.fill()
      }
      // the map's bounds, when something lies past them
      if (content.x < 0 || content.y < 0 || content.width > mapWidth * TILE_SIZE || content.height > mapHeight * TILE_SIZE) {
        ctx.strokeStyle = MINIMAP_BOUNDS
        ctx.lineWidth = 1.5 / k
        ctx.strokeRect(0, 0, mapWidth * TILE_SIZE, mapHeight * TILE_SIZE)
      }
      if ((unresolved.length > 0 || plantsLoading) && retry < 10) setRetry((n) => n + 1)
    }, retry === 0 ? 80 : 500)
    return () => clearTimeout(timer)
  }, [mapWidth, mapHeight, content, nodes, images, assets, loaded, layout, retry])
  // A new map or a change starts the picture retries again.
  useEffect(() => setRetry(0), [nodes, assets])

  const centerAt = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect()
      const fx = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1)
      const fy = Math.min(Math.max((e.clientY - rect.top) / rect.height, 0), 1)
      onCenter(content.x + fx * content.width, content.y + fy * content.height)
    },
    [content, onCenter]
  )

  // The visible part of the map, in minimap pixels.
  const vis = visibleWorldRect(view, dimensions)
  const k = layout.scale / TILE_SIZE
  const frame = { left: (vis.x - content.x) * k, top: (vis.y - content.y) * k, width: vis.width * k, height: vis.height * k }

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
