// The one way a small preview of a map (the resize dialog, the warp destination picker) paints what the map looks like:
// the visible tile layers and the pictures of the visible image layers, bottom layer first, like the editor canvas.
// Previews used to carry their own copy of this and each missed a kind of layer (pictures, in two different dialogs),
// which showed up as a blank preview. Anything that draws a map preview calls this, and LAYER_SCENERY forces a decision
// for every layer type, so a new type cannot be forgotten silently.

import { expandedNodes } from '@/lib/sceneIndex'
import type { SpriteAssetInfo } from '../../../shared/engine/types'
import type { LayerType, MapData } from '@/types/editor'
import { isDataLayer, type DataLayerNode } from '../../../shared/sceneTree'
import { layerTileGrid } from './canvasExtent'
import { recipeOf } from '../../../shared/scatter/recipe'
import { runDrawOrder, sceneLayers } from '../../../shared/sceneLayers'
import { resolveImageItem } from './imageItems'
import { drawResolvedSprite } from './spriteImages'
import { drawTile } from './tileDraw'
import { drawVegetation, plantsLoading } from './vegetation'

/** What a layer type contributes to how the map looks: painted tiles, plants, or nothing a preview should draw. */
export const LAYER_SCENERY: Record<LayerType, 'tiles' | 'plants' | 'none'> = {
  tile: 'tiles',
  scatter: 'plants',
  // gameplay data and editor-only structure: not scenery
  collision: 'none',
  terrain: 'none',
  pluginLayer: 'none',
  objects: 'none',
}

/** The part of a map the preview needs. */
export type SceneryMap = Pick<MapData, 'width' | 'nodes'> & { height?: number }

export interface SceneryOptions {
  /** Loaded tileset images by tileset id (a missing or unfinished one is skipped; draw again when it arrives). */
  tileImages: { get(id: string): HTMLImageElement | undefined }
  /** Sprites and pictures by `imagePickKey`; without them (or while one loads) a picture is reported as unresolved. */
  assets?: Record<string, SpriteAssetInfo>
  /** Extra size added to each tile (in map pixels) so scaled tiles do not leave hairline seams. */
  bleed?: number
  /** Smooth pictures when they are drawn smaller than they are (default: crisp). */
  smooth?: boolean
  /** Called when a Vegetation has plants whose picture is not loaded yet: draw again later. */
  onPlantsLoading?: () => void
}

export interface ItemPoint {
  x: number
  y: number
}

/** Tilesets the visible tile layers and the plants use, so a preview can load just those. */
export function usedTilesetIds(layers: readonly (Pick<DataLayerNode, 'data'> & { recipe?: unknown })[]): Set<string> {
  const used = new Set<string>()
  for (const l of layers) {
    for (const t of Object.values(l.data ?? {})) used.add(t.tilesetId)
    for (const p of l.recipe ? recipeOf(l.recipe).plants : []) if (p.tilesetId) used.add(p.tilesetId)
  }
  used.delete('__collision__')
  return used
}

/**
 * Paints the map's scenery onto `ctx`, whose transform must already map one map pixel to one unit (the caller
 * translates and scales). Returns the anchors of pictures that could not be drawn (no asset yet, or still loading),
 * so the caller can mark them.
 */
export function drawMapScenery(ctx: CanvasRenderingContext2D, map: SceneryMap, opts: SceneryOptions): ItemPoint[] {
  const unresolved: ItemPoint[] = []
  const bleed = opts.bleed ?? 0
  // The tree's layers in draw order (layer nodes and runs of sprites), leaving out what a hidden node hides.
  for (const entry of sceneLayers(expandedNodes(map.nodes), { shownOnly: true })) {
    if (entry.kind === 'sprites') {
      for (const { node: it } of runDrawOrder(entry)) {
        const resolved = opts.assets ? resolveImageItem(it, opts.assets) : null
        if (!resolved) {
          unresolved.push(it)
          continue
        }
        drawResolvedSprite(ctx, resolved, { anchorX: it.x, anchorY: it.y, opacity: it.opacity, mirrorX: it.flipX, mirrorY: it.flipY, rotation: it.rotation, smooth: opts.smooth })
      }
      continue
    }
    const layer = entry.node
    if (layer.type === 'scatter') {
      const sources = { tilesets: opts.tileImages, assets: opts.assets ?? {} }
      drawVegetation(ctx, layer, map.width, sources)
      if (plantsLoading(layer, sources)) opts.onPlantsLoading?.()
    }
    if (LAYER_SCENERY[layer.type] === 'tiles' && isDataLayer(layer)) {
      // Offset cells (an instance's, or any of an open map's) are drawn wherever they are: the canvas has no edge.
      const grid = layerTileGrid(layer, map.width, map.height ?? Number.MAX_SAFE_INTEGER)
      for (const [key, tile] of Object.entries(grid.data)) {
        if (tile.tilesetId === '__collision__') continue
        const img = opts.tileImages.get(tile.tilesetId)
        if (!img || !img.complete || img.naturalWidth === 0) continue
        const idx = Number(key)
        drawTile(ctx, img, tile, grid.col0 + (idx % grid.cols), grid.row0 + Math.floor(idx / grid.cols), 0, bleed, grid.cell)
      }
    }
  }
  return unresolved
}
