import type { ImageDrag } from './imageDrag'
import React from 'react'
import { startFrameLoop } from '@/lib/frameLoop'
import { Shape, Group } from 'react-konva'
import type Konva from 'konva'
import type { MapData, ImageItem } from '@/types/editor'
import { isDataLayer, ownLook, shownCollisionCells } from '../../../../../../shared/sceneTree'
import { layerTileGrid, type TileGrid } from '@/lib/canvasExtent'
import type { LookSet } from '../../../../../../shared/look/types'
import type { SpriteAssetInfo } from '../../../../../../shared/engine/types'
import { drawStill } from '@/lib/stillDrawing'
import { drawResolvedSprite, useSpriteImagesVersion } from '@/lib/spriteImages'
import type { DrawLayer } from '@/lib/sceneIndex'
import { resolveImageItem } from '@/lib/imageItems'
import { imagePickKey } from '@/lib/graphicAssets'
import { mapPixelSize } from '../../../../../../shared/mapSize'
import { useLookView, subjectKey, setCanvasViewRect, type LookViewState } from '@/lib/look/lookView'
import { useLookLibrary } from '@/lib/look/lookLibrary'
import { maskedLook, pictureStack, worldStack } from '@/lib/look/lookSubjects'
import { currentLook } from '@/lib/look/lookDraft'
import { drawGradedArea, drawGradedPicture } from '@/lib/look/lookDraw'
import { pictureBox } from '@/lib/look/pictureBox'
import { drawLayerShadow, drawPictureShadow } from '@/lib/look/shadowDraw'
import { shadowFor } from '../../../../../../shared/look/shadow'
import { recipeOf } from '../../../../../../shared/scatter/recipe'
import { drawScatter, sways, windTime } from '@/lib/scatter'
import { drawReach, drawTile, isAnimatedTile, isPlainTile, onPixels, tileDrawing, useTilesetLooksVersion, type DrawnTile } from '@/lib/tileDraw'

const NO_ASSETS: Record<string, SpriteAssetInfo> = {}

interface KonvaTilemapLayerProps {
  /** The layers to draw, bottom first (a run of the tree's draw order, hidden nodes already left out): layer nodes and runs of sprites. */
  layers: readonly DrawLayer[]
  images: Record<string, HTMLImageElement>
  activeMap: MapData
  spriteAssets?: Record<string, SpriteAssetInfo>
  /** The image being dragged and where the mouse has it right now; drawn there instead of at its saved position. */
  dragRef?: React.MutableRefObject<ImageDrag | null>
}

/** Looks to draw a picture with: the Node it sits in and the look it passes down, the map size and the profile in view (absent = drawn plainly). */
export interface PictureLookContext {
  layer: { id: string; look?: LookSet }
  mapSize: { w: number; h: number }
  view: LookViewState
  /** The look whose mask is being edited: its overlay shows on everything the look reaches. */
  masked?: ReturnType<typeof maskedLook>
}

/** One placed picture on the canvas: the dragged picture at the mouse, and the rest of a dragged group moved along with it. */
export function drawImageItem(ctx: CanvasRenderingContext2D, item: ImageItem, spriteAssets: Record<string, SpriteAssetInfo>, drag: ImageDrag | null, looks?: PictureLookContext) {
  const resolved = resolveImageItem(drag && drag.id === item.id && drag.scale !== undefined ? { ...item, scale: drag.scale } : item, spriteAssets)
  if (!resolved) return
  const at = drag && drag.id === item.id ? drag : drag?.along?.ids.includes(item.id) ? { x: item.x + drag.along.dx, y: item.y + drag.along.dy } : item
  // A turned picture: turn the context around its anchor, so the graded path draws it turned too.
  if (item.rotation) {
    ctx.save()
    ctx.translate(at.x, at.y)
    ctx.rotate((item.rotation * Math.PI) / 180)
    ctx.translate(-at.x, -at.y)
    drawImageItem(ctx, { ...item, rotation: 0 }, spriteAssets, drag, looks)
    ctx.restore()
    return
  }
  if (looks && looks.view.enabled) {
    const own = ownLook(item)
    const shadow = shadowFor([currentLook(own), currentLook(looks.layer.look)], looks.view.profile)
    const { src } = resolved
    const { box, mirrorX, mirrorY } = pictureBox(item, resolved, at)
    if (shadow) drawPictureShadow(ctx, shadow, { img: resolved.img, src, box, mirrorX, mirrorY, opacity: item.opacity })
    const stack = pictureStack({ look: own }, looks.layer, looks.view.profile)
    if (stack.length > 0) {
      const key = `${imagePickKey(item)}@${src.x},${src.y},${src.w},${src.h}`
      const masked = !!looks.masked && (looks.masked.set === own || looks.masked.set === looks.layer.look)
      if (drawGradedPicture(ctx, { img: resolved.img, src, box, mirrorX, mirrorY, opacity: item.opacity, key }, stack, masked, looks.mapSize)) return
    }
  }
  drawResolvedSprite(ctx, resolved, {
    anchorX: at.x,
    anchorY: at.y,
    opacity: item.opacity,
    mirrorX: !!item.flipX,
    mirrorY: !!item.flipY,
  })
}

/**
 * The tiles of a layer's grid between two of its columns / rows (inclusive; clipped to the grid), the way the game draws them
 * (lib/tileDraw.ts: atlas, big tiles, texture origin, tints, alternatives, the animation frame of `timeMs`). Tiles with a z
 * of their own draw after the others, lowest first (Godot's z index inside a layer).
 */
function drawTiles(ctx: CanvasRenderingContext2D, grid: TileGrid, images: Record<string, HTMLImageElement>, x0: number, y0: number, x1: number, y1: number, timeMs = 0) {
  const raised: { z: number; tile: DrawnTile; col: number; row: number }[] = []
  const { data, cols, cell } = grid
  const snap = onPixels(ctx.getTransform())
  const c0 = Math.max(x0, grid.col0)
  const r0 = Math.max(y0, grid.row0)
  const c1 = Math.min(x1, grid.col0 + grid.cols - 1)
  const r1 = Math.min(y1, grid.row0 + grid.rows - 1)
  for (let ty = r0; ty <= r1; ty++) {
    const rowOffset = (ty - grid.row0) * cols - grid.col0
    const y = ty * cell
    for (let tx = c0; tx <= c1; tx++) {
      const tile = data[rowOffset + tx]
      if (!tile) continue
      const x = tx * cell

      if (tile.tilesetId === '__collision__') {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.2)'
        ctx.fillRect(x, y, cell, cell)

        ctx.strokeStyle = 'rgba(239, 68, 68, 0.5)'
        ctx.lineWidth = 1
        ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1)

        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + cell, y + cell)
        ctx.moveTo(x + cell, y)
        ctx.lineTo(x, y + cell)
        ctx.stroke()
        continue
      }

      const img = images[tile.tilesetId]
      if (img && img.complete && img.naturalWidth > 0) {
        if (isPlainTile(tile)) {
          drawTile(ctx, img, tile, tx, ty, timeMs, 0, cell, snap)
          continue
        }
        const z = tileDrawing(tile, tx, ty, timeMs).z
        if (z === 0) drawTile(ctx, img, tile, tx, ty, timeMs, 0, cell, snap)
        else raised.push({ z, tile, col: tx, row: ty })
      }
    }
  }
  raised.sort((a, b) => a.z - b.z)
  for (const r of raised) drawTile(ctx, images[r.tile.tilesetId], r.tile, r.col, r.row, timeMs, 0, cell, snap)
}

const animatedCache = new WeakMap<object, { version: number; animated: boolean }>()
/** Whether a layer has an animated tile (the canvas then redraws it as time goes); cached per tiles object. */
function hasAnimatedTiles(data: Readonly<Record<string, DrawnTile>> | undefined, looksVersion: number): boolean {
  if (!data) return false
  const hit = animatedCache.get(data)
  if (hit && hit.version === looksVersion) return hit.animated
  const animated = Object.values(data).some(isAnimatedTile)
  animatedCache.set(data, { version: looksVersion, animated })
  return animated
}

/** How many of the tilesets' pictures are there to draw with. */
const loadedImages = (images: Record<string, HTMLImageElement>): number => Object.values(images).filter((i) => i.complete && i.naturalWidth > 0).length

/** Frames per second the canvas redraws animated tiles at, and plants in the wind: those that move by whole pixels need no more. */
const ANIMATION_FPS = 12
const WIND_FPS = 15
const SMOOTH_WIND_FPS = 30

/** The part of the map the stage shows, in map pixels. */
export function stageViewRect(stage: Konva.Stage | null): { x: number; y: number; w: number; h: number } | null {
  if (!stage) return null
  const scale = stage.scaleX() || 1
  return { x: -stage.x() / scale, y: -stage.y() / scale, w: stage.width() / scale, h: stage.height() / scale }
}

// The same layer: the same node and look, or the same host, look and sprites.
function sameLayer(a: DrawLayer, b: DrawLayer): boolean {
  if (a.kind === 'layer') return b.kind === 'layer' && a.node === b.node && a.look === b.look && a.opacity === b.opacity
  return b.kind === 'sprites' && a.host === b.host && a.look === b.look && a.pictures.length === b.pictures.length && a.pictures.every((p, i) => p === b.pictures[i])
}

/** Same layers in the same order: the tree handed out a new plan but nothing in this run changed. */
const sameLayers = (a: KonvaTilemapLayerProps, b: KonvaTilemapLayerProps) =>
  a.images === b.images && a.activeMap === b.activeMap && a.spriteAssets === b.spriteAssets && a.dragRef === b.dragRef && a.layers.length === b.layers.length && a.layers.every((l, i) => sameLayer(l, b.layers[i]))

export const KonvaTilemapLayer = React.memo(function KonvaTilemapLayer({
  layers,
  images,
  activeMap,
  spriteAssets = NO_ASSETS,
  dragRef,
}: KonvaTilemapLayerProps) {
  // Redraw image layers once a sprite sheet they use finishes loading.
  const imagesVersion = useSpriteImagesVersion()
  // Looks: the profile in view, on / off, the mask being edited; the shaders of the library.
  const view = useLookView()
  // (the library is read while drawing; subscribing redraws when its shaders change)
  useLookLibrary()
  const px = mapPixelSize(activeMap)
  const mapSize = { w: px.width, h: px.height }
  const masked = maskedLook(activeMap.nodes, view.mask)
  // Animated tiles (Godot's atlas animation): while a drawn layer uses them, the canvas redraws at a steady rate.
  const looksVersion = useTilesetLooksVersion()
  const groupRef = React.useRef<Konva.Group>(null)
  /** When animated tiles or plants in the wind were drawn last, and the layers that had some on the canvas then. */
  const animatedAt = React.useRef(0)
  const moving = React.useRef(new Set<string>())
  const anyAnimated = layers.some((l) => l.kind === 'layer' && l.node.type !== 'collision' && isDataLayer(l.node) && hasAnimatedTiles(l.node.data, looksVersion))
  const { animate } = view
  const blowing = layers.flatMap((l) => (l.kind === 'layer' && l.node.type === 'scatter' && sways(l.node) ? [recipeOf(l.node.recipe).wind] : []))
  const windFps = blowing.length === 0 ? 0 : blowing.every((w) => w.pixels) ? WIND_FPS : SMOOTH_WIND_FPS
  const fps = animate ? windFps || (anyAnimated ? ANIMATION_FPS : 0) : 0
  React.useEffect(() => {
    if (!fps) return
    return startFrameLoop(
      (now) => {
        // (nothing that moves is in view, or a look or light that moves has just drawn it)
        if (moving.current.size > 0 && now - animatedAt.current > 800 / fps) groupRef.current?.getLayer()?.batchDraw()
      },
      { fps }
    )
  }, [fps])
  const noteMoving = (id: string, shown: boolean) => {
    if (!shown) return void moving.current.delete(id)
    moving.current.add(id)
    animatedAt.current = performance.now()
  }

  return (
    <Group listening={false} ref={groupRef}>
      {layers.map((entry) => entry.kind === 'sprites' ? (
        <Shape
          key={`${entry.key}:${imagesVersion}`}
          listening={false}
          perfectDrawEnabled={false}
          shadowForStrokeEnabled={false}
          sceneFunc={(context) => {
            const ctx = context._context as CanvasRenderingContext2D
            const looks = { layer: { id: entry.host.id, look: entry.look }, mapSize, view, masked }
            for (const item of entry.pictures) {
              drawImageItem(ctx, item, spriteAssets, dragRef?.current ?? null, looks)
            }
          }}
        />
      ) : (
        <Shape
          key={entry.node.type === 'scatter' ? `${entry.key}:${imagesVersion}` : `${entry.key}:${looksVersion}`}
          opacity={entry.opacity}
          listening={false}
          perfectDrawEnabled={false}
          shadowForStrokeEnabled={false}
          sceneFunc={(context, shape) => {
            const ctx = context._context as CanvasRenderingContext2D
            ctx.imageSmoothingEnabled = false
            const layer = entry.node
            const look = entry.look

            if (layer.type === 'scatter') {
              const along = dragRef?.current?.along
              const blown = animate && sways(layer)
              const shown = drawScatter(ctx, layer, activeMap.width, { tilesets: images, assets: spriteAssets }, { time: blown ? windTime() : null, offset: along?.ids.includes(layer.id) ? { x: along.dx, y: along.dy } : undefined })
              noteMoving(layer.id, blown && shown)
              return
            }
            if (!isDataLayer(layer)) return
            const animated = animate && layer.type !== 'collision' && hasAnimatedTiles(layer.data, looksVersion)
            noteMoving(layer.id, animated)
            const mapWidth = activeMap.width
            const mapHeight = activeMap.height
            // The canvas has no edge: the layer's cells wherever they are (offsets from their anchor, or map cells), as a grid.
            const own = layer.type === 'collision' ? shownCollisionCells(layer) : layer.data
            const grid = layerTileGrid({ ...layer, data: own }, mapWidth, mapHeight)
            const cell = grid.cell
            if (Object.keys(grid.data).length === 0) return
            const last = { x: grid.col0 + grid.cols - 1, y: grid.row0 + grid.rows - 1 }

            // A StaticBody or TileMap inside a Node being dragged: its painted tiles go along by the whole tiles the Node has
            // moved (drawn plainly, without its look, until the drop).
            const along = dragRef?.current?.along
            if (along?.ids.includes(layer.id)) {
              ctx.save()
              ctx.translate(Math.round(along.dx / cell) * cell, Math.round(along.dy / cell) * cell)
              drawTiles(ctx, grid, images, grid.col0, grid.row0, last.x, last.y)
              ctx.restore()
              return
            }

            // The visible tiles only
            const stage = shape.getStage()
            const rect = stageViewRect(stage)
            setCanvasViewRect(rect)
            let minTileX = grid.col0
            let maxTileX = last.x
            let minTileY = grid.row0
            let maxTileY = last.y
            if (rect) {
              // big tiles and texture origins draw outside their own cell: a wider margin for them
              const reach = drawReach() + 1
              minTileX = Math.max(minTileX, Math.floor(rect.x / cell) - reach)
              minTileY = Math.max(minTileY, Math.floor(rect.y / cell) - reach)
              maxTileX = Math.min(maxTileX, Math.ceil((rect.x + rect.w) / cell) + reach)
              maxTileY = Math.min(maxTileY, Math.ceil((rect.y + rect.h) / cell) + reach)
            }
            if (maxTileX < minTileX || maxTileY < minTileY) return

            // Its drop shadow first, under the tiles (worked out on the grid, drawn where the grid is).
            const shadow = view.enabled && layer.type === 'tile' ? shadowFor([currentLook(look)], view.profile) : null
            if (shadow) {
              const gx = grid.col0 * cell
              const gy = grid.row0 * cell
              const frame = rect ?? { x: 0, y: 0, w: mapSize.w, h: mapSize.h }
              ctx.save()
              ctx.translate(gx, gy)
              drawLayerShadow(ctx, shadow, { layerId: layer.id, data: grid.data, tilesets: images, mapW: grid.cols, mapH: grid.rows, cell, view: { ...frame, x: frame.x - gx, y: frame.y - gy } })
              ctx.restore()
            }

            // A layer with a look: the visible tiles (and a margin, so a pan or zoom reuses the result) are drawn offscreen,
            // graded with the game's shader, drawn back.
            if (view.enabled && layer.type === 'tile' && look) {
              const stack = worldStack(look, view.profile)
              const area = { x: minTileX * cell, y: minTileY * cell, w: (maxTileX - minTileX + 1) * cell, h: (maxTileY - minTileY + 1) * cell }
              const subject = subjectKey({ kind: 'layer', layerId: layer.id })
              const frame = rect ?? { x: 0, y: 0, w: mapSize.w, h: mapSize.h }
              // cached per layer while its tiles (and the tilesets loaded so far) are the same
              const loaded = loadedImages(images)
              const cacheAs = {
                data: grid.data,
                version: `${cell}|${grid.col0},${grid.row0},${grid.cols}x${grid.rows}|${loaded}|${Object.keys(images).length}`,
                bounds: { x: grid.col0 * cell, y: grid.row0 * cell, w: grid.cols * cell, h: grid.rows * cell },
                res: (stage?.scaleX() || 1) * context.getCanvas().getPixelRatio(),
              }
              const paintBox = (c: CanvasRenderingContext2D, b: { x: number; y: number; w: number; h: number }) =>
                drawTiles(c, grid, images, Math.floor(b.x / cell), Math.floor(b.y / cell), Math.ceil((b.x + b.w) / cell) - 1, Math.ceil((b.y + b.h) / cell) - 1)
              if (drawGradedArea(ctx, area, stack, { id: subject, masked: masked?.set === look }, mapSize, frame, paintBox, cacheAs)) return
            }

            if (animated) {
              drawTiles(ctx, grid, images, minTileX, minTileY, maxTileX, maxTileY, performance.now())
              return
            }
            // (big tiles reach past their cell: the boxes have room for them, and are cut back to cells to draw)
            const reach = drawReach()
            const around = (x0: number, y0: number, x1: number, y1: number) => ({ x: (x0 - reach) * cell, y: (y0 - reach) * cell, w: (x1 - x0 + 1 + 2 * reach) * cell, h: (y1 - y0 + 1 + 2 * reach) * cell })
            const whole = around(grid.col0, grid.row0, last.x, last.y)
            drawStill(ctx, `${activeMap.folderPath ?? ''}/${activeMap.fileName}/${layer.id}`, [layer, images, loadedImages(images), looksVersion], around(minTileX, minTileY, maxTileX, maxTileY), whole, (c, b) =>
              drawTiles(c, grid, images, Math.floor(b.x / cell), Math.floor(b.y / cell), Math.ceil((b.x + b.w) / cell) - 1, Math.ceil((b.y + b.h) / cell) - 1)
            )
          }}
        />
      ))}
    </Group>
  )
}, sameLayers)
