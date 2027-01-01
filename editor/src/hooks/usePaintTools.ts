import { useCallback } from 'react'
import { TileSelection, ActiveTool, PaintMode, DebugInfo, MapData, Pos } from '@/types/editor'
import { autotilePaint, brushPaint, bucketFill, cellsOnLine, erase, fillCells, floodRegion, layerGrid, lineFill, rectangleFill, rectCells, scatterPaint, terrainKeyOf, type TileMap } from '@/lib/paintOps'
import type { AutotileBrush, AutotileJoin } from '@/lib/autotiles'
import { cellsOnPath, type AutotileSet } from '../../../shared/autotile'
import { fitSelectionToLayer, partSelection, targetLayerIndex } from '@/lib/layerSelection'
import { paintCollision } from '@/lib/sceneOps'
import { lockedNode, shown, type SceneIndex } from '@/lib/sceneIndex'
import { polygonEditStore } from '@/lib/polygonEditStore'
import { findNode, isDataLayer, updateNode, type CollisionLayerNode, type DataLayerNode, type ScatterNode, type SceneNode } from '../../../shared/sceneTree'
import { collisionTargetOf, editCollisionTarget } from '@/lib/areaView'
import { cellSizeOf, type CellSize } from '../../../shared/cellKeys'
import { fillScatterArea, paintScatterArea } from '@/lib/scatterPaint'

const COLLISION_MARKER: TileSelection = { width: 1, height: 1, tiles: [{ tilesetId: '__collision__', x: 0, y: 0 }] }

/** What a layer paints with: a collision layer always takes the collision marker (fitted from the selection, or the marker itself). */
function selectionFor(layer: DataLayerNode, selection: TileSelection | null): TileSelection | null {
  if (layer.type === 'collision') return (selection && fitSelectionToLayer('collision', selection)) || COLLISION_MARKER
  return selection && fitSelectionToLayer(layer.type, selection)
}

/**
 * The layer with its newly painted data. On a collision layer the new cells join the picked tiles item of the Collision
 * panel; with none picked (or a shape picked) a new tiles item is made and picked, so every painted tile is in an item.
 */
export function withPaintedData(layer: DataLayerNode, data: TileMap): DataLayerNode {
  if (layer.type !== 'collision') return { ...layer, data }
  const painted = paintCollision(layer, data, polygonEditStore.get().selectedShapeId, () => crypto.randomUUID())
  if (painted.created && painted.tilesId) polygonEditStore.set({ selectedShapeId: painted.tilesId })
  return painted.layer
}

interface UsePaintToolsProps {
  activeMap: MapData | null
  activeLayerId: string | null
  tileSelection: TileSelection | null
  /** Pinned: a multi-layer selection paints into every layer it was sampled from. */
  pinSelection?: boolean
  activeTool: ActiveTool
  paintMode: PaintMode
  paintStartPos: Pos | null
  /**
   * A picked autotile terrain (docs/tilesets.md): the brush, rectangle and bucket paint it instead of the tile selection, and
   * the eraser repairs the edges around what it clears. Only on tile layers (not collision); never in a pinned multi-layer paint.
   */
  autotile?: { brush: AutotileBrush; set: AutotileSet; join: AutotileJoin } | null
  /** Random mode: the share of the stamp's cells the brush paints (0..1, 1 = all of them). */
  scatterDensity?: number
  /** The size of the cells a Scatter node's area is painted with (lib/scatterPaint.ts); the positions given are counted in them. */
  scatterCell?: CellSize
  /** The latest scene tree index, read synchronously so several paint calls in one tick compose. */
  getIndex: () => SceneIndex
  /** Changes the tree: with a history step (`commit`) or without one (`commitView`, a stroke in progress). */
  commit: (updater: (prev: SceneNode[]) => SceneNode[]) => void
  commitView: (updater: (prev: SceneNode[]) => SceneNode[]) => void
  setDebugInfo: (info: DebugInfo) => void
}

/** The active layer if it can be painted, otherwise the reason it cannot. */
function locatePaintableLayer(index: SceneIndex, layerId: string, mapWidth = 0): string | DataLayerNode {
  const node = index.byId.get(layerId)?.node
  if (!node) return 'Layer not found'
  // An entity's Area paints like a StaticBody, through its collision-layer view.
  if (node.type === 'area') {
    if (lockedNode(index, layerId) || !shown(index, layerId)) return 'Layer locked/hidden'
    return collisionTargetOf(index, layerId, mapWidth) ?? 'Only layers can be painted'
  }
  if (node.type === 'group') return 'Node hold nodes, not tiles'
  if (!isDataLayer(node)) return 'Only layers can be painted'
  if (lockedNode(index, layerId) || !shown(index, layerId)) return 'Layer locked/hidden'
  return node
}

interface MultiTarget {
  layer: DataLayerNode
  selection: TileSelection
}

/** The paintable layers of a multi-layer selection, each with the cells it contributed; only those with the active layer's cell size (the stroke is in its cells). */
function multiTargets(index: SceneIndex, selection: TileSelection, activeLayerId: string): MultiTarget[] {
  const cell = cellSizeOf(index.byId.get(activeLayerId)?.node)
  const seen = new Set<string>()
  const targets: MultiTarget[] = []
  for (const part of selection.layers || []) {
    const at = targetLayerIndex(index.layers, part)
    if (at === -1) continue
    const layer = index.layers[at]
    if (seen.has(layer.id) || !isDataLayer(layer) || cellSizeOf(layer) !== cell || locatePaintableLayer(index, layer.id) === 'Layer locked/hidden') continue
    seen.add(layer.id)
    targets.push({ layer, selection: partSelection(selection, part) })
  }
  return targets
}

/**
 * Thin React wrapper around the pure operations in `lib/paintOps`:
 * validates the target layer, runs the op, then publishes the result once
 * (tree change, optional history step). No side effects run inside React updaters.
 */
export function usePaintTools({
  activeMap,
  activeLayerId,
  tileSelection,
  pinSelection = false,
  activeTool,
  paintMode,
  paintStartPos,
  autotile = null,
  scatterDensity = 1,
  scatterCell = 32,
  getIndex,
  commit,
  commitView,
  setDebugInfo,
}: UsePaintToolsProps) {
  const mapWidth = activeMap?.width ?? 0
  const mapHeight = activeMap?.height ?? 0
  const hasMap = !!activeMap
  const size = { width: mapWidth, height: mapHeight }

  const isMulti = !autotile && pinSelection && !!tileSelection?.layers && tileSelection.layers.length > 1
  /** The autotile stroke for a layer: only tile-like layers take terrains (a collision layer paints its marker). */
  const autotileFor = (layer: DataLayerNode, terrain: string | null, path?: { prev: Pos | null }) =>
    autotile && layer.type !== 'collision'
      ? { set: autotile.set, tilesetId: autotile.brush.tilesetId, terrain, path: !!path && autotile.join === 'path' && autotile.set.mode !== 'corners', prev: path?.prev ?? null }
      : null
  // Several layers painted at once stay in step: per-cell randomness would give each layer a different pick.
  const multiMode: PaintMode = paintMode === 'random' ? 'discontinuous' : paintMode

  const publishMany = useCallback(
    (updates: Map<string, TileMap>, withHistory: boolean) => {
      const apply = (prev: SceneNode[]) => {
        let next = prev
        for (const [id, data] of updates) {
          next =
            findNode(next, id)?.type === 'area'
              ? editCollisionTarget(next, id, mapWidth, (view) => withPaintedData(view, data) as CollisionLayerNode)
              : updateNode(next, id, (n) => (isDataLayer(n) ? withPaintedData(n, data) : n))
        }
        return next
      }
      if (withHistory) commit(apply)
      else commitView(apply)
    },
    [commit, commitView, mapWidth]
  )

  const publish = useCallback((layerId: string, data: TileMap, withHistory: boolean) => publishMany(new Map([[layerId, data]]), withHistory), [publishMany])

  /**
   * The active Scatter node's area changed by `change` (its cells are not tiles: a brush of its own size marks where plants grow).
   * False when the active layer is no Scatter node; the message when it cannot be painted.
   */
  const paintScatter = useCallback(
    (change: (node: ScatterNode) => ScatterNode, withHistory: boolean): boolean | string => {
      const index = getIndex()
      const node = index.byId.get(activeLayerId ?? '')?.node
      if (node?.type !== 'scatter') return false
      if (lockedNode(index, node.id) || !shown(index, node.id)) return 'Layer locked/hidden'
      const next = change(node)
      if (next !== node) (withHistory ? commit : commitView)((prev) => updateNode(prev, node.id, () => next))
      return true
    },
    [activeLayerId, commit, commitView, getIndex]
  )

  /**
   * Paints (brush) or erases the cell (gridX, gridY); with `from` (the cell the stroke was at before this mouse move), every
   * cell on the way too, in one change. Success is not reported to the debug info: a stroke would re-render on every cell.
   */
  const handlePaint = useCallback(
    (gridX: number, gridY: number, from?: { x: number; y: number }) => {
      const time = Date.now()
      if (!hasMap) { setDebugInfo({ action: 'paint', error: 'No active map', time }); return }
      if (!activeLayerId) { setDebugInfo({ action: 'paint', error: 'No active layer', time }); return }
      const activeType = getIndex().byId.get(activeLayerId)?.node.type
      const activeIsCollision = activeType === 'collision' || activeType === 'area'
      if (activeType === 'scatter') {
        if (activeTool !== 'brush' && activeTool !== 'eraser') return
        const done = paintScatter((n) => paintScatterArea(n, size, scatterCell, activeTool === 'brush', from ? cellsOnLine(from.x, from.y, gridX, gridY).slice(1) : [{ x: gridX, y: gridY }]), false)
        if (typeof done === 'string') setDebugInfo({ action: 'paint', error: done, time })
        return
      }
      if (activeTool === 'brush' && !tileSelection && !autotile && !activeIsCollision) { setDebugInfo({ action: 'paint', error: 'No tile selected', time }); return }
      // No map-edge check: offset cells paint anywhere (the infinite canvas), map cells stay on the map (lib/paintOps.ts).

      const cells = from ? cellsOnLine(from.x, from.y, gridX, gridY).slice(1) : [{ x: gridX, y: gridY }]
      // Each cell of the stroke applied to the data in turn; null when nothing changed.
      const stroke = (start: TileMap | undefined, one: (data: TileMap | undefined, x: number, y: number) => TileMap | null): TileMap | null => {
        let data = start
        let changed = false
        for (const c of cells) {
          const next = one(data, c.x, c.y)
          if (next && next !== data) {
            data = next
            changed = true
          }
        }
        return changed && data ? data : null
      }

      if (isMulti && tileSelection) {
        const targets = multiTargets(getIndex(), tileSelection, activeLayerId)
        if (targets.length === 0) { setDebugInfo({ action: 'paint', error: 'No paintable layer in the selection', time }); return }
        const updates = new Map<string, TileMap>()
        for (const t of targets) {
          const data =
            activeTool === 'brush'
              ? stroke(t.layer.data, (d, x, y) => brushPaint(d, layerGrid(size, t.layer), x, y, t.selection, multiMode, paintStartPos))
              : activeTool === 'eraser'
                ? stroke(t.layer.data, (d, x, y) => erase(d, layerGrid(size, t.layer), x, y))
                : null
          if (data) updates.set(t.layer.id, data)
        }
        if (updates.size > 0) publishMany(updates, false)
        return
      }

      const layer = locatePaintableLayer(getIndex(), activeLayerId, mapWidth)
      if (typeof layer === 'string') { setDebugInfo({ action: 'paint', error: layer, time }); return }

      let data: TileMap | null = null
      // A picked terrain: the whole stroke segment in one solve (a Path stroke walks side by side, never diagonally).
      const terrainStroke = activeTool === 'brush' || activeTool === 'eraser' ? autotileFor(layer, activeTool === 'brush' ? (autotile?.brush.terrain ?? null) : null, { prev: from ?? null }) : null
      if (terrainStroke) {
        const segment = from ? (terrainStroke.path ? cellsOnPath(from, { x: gridX, y: gridY }) : cellsOnLine(from.x, from.y, gridX, gridY)).slice(1) : [{ x: gridX, y: gridY }]
        data = autotilePaint(layer.data, layerGrid(size, layer), segment, terrainStroke)
        if (data) publish(layer.id, data, false)
        return
      }
      if (activeTool === 'brush') {
        const fitted = selectionFor(layer, tileSelection)
        if (!fitted) { setDebugInfo({ action: 'paint', error: 'Pick a tile for this layer', time }); return }
        data =
          paintMode === 'random' && scatterDensity < 1
            ? stroke(layer.data, (d, x, y) => scatterPaint(d, layerGrid(size, layer), x, y, fitted, scatterDensity))
            : stroke(layer.data, (d, x, y) => brushPaint(d, layerGrid(size, layer), x, y, fitted, paintMode, paintStartPos))
      } else if (activeTool === 'eraser') {
        data = stroke(layer.data, (d, x, y) => erase(d, layerGrid(size, layer), x, y))
        if (!data) return
      }

      if (data) publish(layer.id, data, false)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasMap, mapWidth, mapHeight, activeLayerId, tileSelection, activeTool, paintMode, paintStartPos, isMulti, multiMode, autotile, scatterDensity, scatterCell, paintScatter, getIndex, publish, publishMany, setDebugInfo]
  )

  const handlePaintBucket = useCallback(
    (gridX: number, gridY: number) => {
      if (!hasMap || !activeLayerId) return
      if (paintScatter((n) => fillScatterArea(n, size, scatterCell, { x: gridX, y: gridY }), true)) return

      if (isMulti && tileSelection) {
        const targets = multiTargets(getIndex(), tileSelection, activeLayerId)
        // The region is decided on the active layer (or the first one in the selection) and filled on all of them.
        const primary = targets.find((t) => t.layer.id === activeLayerId) ?? targets[0]
        if (!primary) return
        const region = floodRegion(primary.layer.data, layerGrid(size, primary.layer), gridX, gridY)
        if (!region) return
        const anchor = paintStartPos ?? { x: gridX, y: gridY }
        const updates = new Map<string, TileMap>()
        for (const t of targets) {
          const data = fillCells(t.layer.data, layerGrid(size, t.layer), region, t.selection, multiMode, anchor)
          if (data) updates.set(t.layer.id, data)
        }
        if (updates.size > 0) publishMany(updates, true)
        return
      }

      const layer = locatePaintableLayer(getIndex(), activeLayerId, mapWidth)
      if (typeof layer === 'string') return
      const terrain = autotileFor(layer, autotile?.brush.terrain ?? null)
      if (terrain) {
        const region = floodRegion(layer.data, layerGrid(size, layer), gridX, gridY, terrainKeyOf(terrain.set, terrain.tilesetId))
        const data = region && autotilePaint(layer.data, layerGrid(size, layer), region, terrain)
        if (data) publish(layer.id, data, true)
        return
      }
      const fitted = selectionFor(layer, tileSelection)
      if (!fitted) return
      const data = bucketFill(layer.data, layerGrid(size, layer), gridX, gridY, fitted, paintMode, paintStartPos)
      if (data) publish(layer.id, data, true)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasMap, mapWidth, mapHeight, activeLayerId, tileSelection, paintMode, paintStartPos, isMulti, multiMode, autotile, scatterCell, paintScatter, getIndex, publish, publishMany]
  )

  /** The drag tools: the rectangle fills the box, the Line tool (Godot's) paints the straight line between the two cells. */
  const handleRectangleFill = useCallback(
    (startPos: Pos, endPos: Pos) => {
      if (!hasMap || !activeLayerId) return
      const line = activeTool === 'line'
      const fill = line ? lineFill : rectangleFill
      if (paintScatter((n) => paintScatterArea(n, size, scatterCell, true, line ? cellsOnLine(startPos.x, startPos.y, endPos.x, endPos.y) : rectCells(n.cellAnchor ? layerGrid(size, n) : { ...size, cellSize: scatterCell }, startPos, endPos)), true)) return

      if (isMulti && tileSelection) {
        const updates = new Map<string, TileMap>()
        for (const t of multiTargets(getIndex(), tileSelection, activeLayerId)) {
          const data = fill(t.layer.data, layerGrid(size, t.layer), startPos, endPos, t.selection, multiMode)
          if (data) updates.set(t.layer.id, data)
        }
        if (updates.size > 0) publishMany(updates, true)
        return
      }

      const layer = locatePaintableLayer(getIndex(), activeLayerId, mapWidth)
      if (typeof layer === 'string') return
      const terrain = autotileFor(layer, autotile?.brush.terrain ?? null)
      if (terrain) {
        const cells = line ? cellsOnLine(startPos.x, startPos.y, endPos.x, endPos.y) : rectCells(layerGrid(size, layer), startPos, endPos)
        const data = autotilePaint(layer.data, layerGrid(size, layer), cells, terrain)
        if (data) publish(layer.id, data, true)
        return
      }
      const fitted = selectionFor(layer, tileSelection)
      if (!fitted) return
      const data = fill(layer.data, layerGrid(size, layer), startPos, endPos, fitted, paintMode)
      if (data) publish(layer.id, data, true)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasMap, mapWidth, mapHeight, activeLayerId, tileSelection, activeTool, paintMode, isMulti, multiMode, autotile, scatterCell, paintScatter, getIndex, publish, publishMany]
  )

  return { handlePaint, handlePaintBucket, handleRectangleFill }
}
