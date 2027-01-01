import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type Konva from 'konva'
import { Group, Rect, Shape } from 'react-konva'
import type { ActiveTool, CollisionShape, EntityData, ShapePoint } from '@/types/editor'
import { collisionLayerLike, collisionShapeNodes, collisionTileNodes, shownCollisionCells, type CollisionLayerNode } from '../../../../../../shared/sceneTree'
import { collisionTargetOf, shownAreas } from '@/lib/areaView'
import { lockedNode, shown, type SceneIndex } from '@/lib/sceneIndex'
import { translatePoints } from '../../../../../../shared/collisionShapes'
import { cellGroupId, tileGroupCells } from '../../../../../../shared/collisionLayers'
import { cellAt, cellPos, cellSizeOf } from '../../../../../../shared/cellKeys'
import { isShapeTool } from '@/lib/canvasTools'
import { colliderLocalRect, colliderPolygon, normalizeCollider } from '@/lib/entityVisuals'
import {
  alignmentGuides,
  closesAt,
  dedupePoints,
  hitEdge,
  hitShape,
  hitVertex,
  insertPoint,
  lockAxis,
  newShapeId,
  polygonColliderBox,
  rectCorners,
  removePoint,
  resizeRectShape,
  roundPoint,
  shapeBounds,
  shapeRect,
  type Guide,
} from '@/lib/polygonEdit'
import { HANDLES, handlePoint, resizeArea, type Handle } from '@/lib/entityResize'
import type { Rect as GeoRect } from '@/lib/entityVisuals'
import { currentGrid } from '@/store/gridStore'
import { polygonEditStore, usePolygonEdit } from '@/lib/polygonEditStore'
import { setStageCursor } from '../canvasUtils'
import { keepsArrows } from '@/lib/imageNudge'
import { matchActions } from '@/lib/shortcuts'
import { useBindings } from '@/store/shortcutStore'
import { MOVE_CURSOR, PEN_CLOSE_CURSOR, TOOL_CURSORS } from '@/lib/toolCursors'
import { anchorTileOf } from '../../../../../../shared/engine/triggerAreas'
import { drawnAnchor, type Visuals } from './KonvaEntities'
import { useViewActiveRef } from '@/lib/viewActive'

/** Id of the one shape shown while an entity's polygon collider is edited. */
const COLLIDER_SHAPE_ID = '__collider__'
const FILL = 'rgba(239,68,68,0.22)'
const STROKE = 'rgba(239,68,68,0.95)'
// An entity's Area: light blue, its painted tiles with a dot in the middle (a StaticBody's have a cross).
const AREA_FILL = 'rgba(56,189,248,0.2)'
const AREA_STROKE = 'rgba(56,189,248,0.95)'
const AREA_DOT = 'rgba(186,230,253,0.95)'
// The area of a Scatter node: lime, faint, so what grows there is seen while it is painted.
const PLANT_FILL = 'rgba(163,230,53,0.14)'
const PLANT_STROKE = 'rgba(163,230,53,0.95)'
type Tone = { fill: string; stroke: string }
const BODY_TONE: Tone = { fill: FILL, stroke: STROKE }
const AREA_TONE: Tone = { fill: AREA_FILL, stroke: AREA_STROKE }
const PLANT_TONE: Tone = { fill: PLANT_FILL, stroke: PLANT_STROKE }
const SELECTED = '#fbbf24'
const GUIDE_EXACT = '#22d3ee'
const GUIDE_NEAR = 'rgba(34,211,238,0.55)'

interface Props {
  /** The scene tree's index (the collision layers, and whether they are shown or locked). */
  index: SceneIndex
  activeLayerId: string | null
  entities: readonly EntityData[]
  /** While an entity is selected the layer's shapes are not edited (clicks pick and drag entities). */
  selectedEntityId?: string | null
  /** Tiles across, to find the cells of the picked tiles item. */
  mapWidth?: number
  /** Tiles down (a dragged tiles item stays on the map). */
  mapHeight?: number
  /** The map tool: Move picks and drags shapes and tiles items, Edit points drags points, Pen draws (others: the editor is off). */
  tool?: ActiveTool
  /** Editing is only on in the active map's canvas; other map tabs just draw the shapes. */
  enabled?: boolean
  /** An entity or a picture is being placed: clicks go to the placement, not to the shapes. */
  placing?: boolean
  /** Replaces the shapes of a collision layer (one undo step). */
  setShapes?: (layerId: string, shapes: readonly CollisionShape[]) => void
  /** Removes an item (a tiles item with its cells, or a shape) of a collision layer (one undo step). */
  deleteItem?: (itemId: string) => void
  /** Moves a tiles item of the active collision layer by whole tiles (one undo step). */
  moveTiles?: (layerId: string, groupId: string, dCol: number, dRow: number) => void
  updateComponentProps?: (entityId: string, type: 'Collider', props: Record<string, unknown>) => void
  /** Moves the whole active StaticBody or Area (its shapes and tiles) by (dx, dy) pixels: Move + arrow keys with nothing picked. */
  moveLayer?: (layerId: string, dx: number, dy: number) => void
  /** The magnet: on, a rectangle drawn with the Rectangle shape tool has its corners on grid lines; off, on whole pixels. */
  snapToGrid?: boolean
  /** Where the entities are drawn while one is dragged: an entity's Areas move with it. */
  visuals?: React.MutableRefObject<Visuals>
}

type Drag =
  | { kind: 'vertex'; shapeId: string; index: number; start: ShapePoint; moved: boolean }
  | { kind: 'shape'; shapeId: string; start: ShapePoint; moved: boolean }
  | { kind: 'tiles'; groupId: string; start: ShapePoint; dCol: number; dRow: number; moved: boolean }
  | { kind: 'rect'; start: ShapePoint }
  | { kind: 'resize'; shapeId: string; handle: Handle; start: GeoRect; moved: boolean }

/** The cursor over each Resize handle. */
const RESIZE_CURSORS: Record<Handle, string> = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize' }

/** Arrow keys as a direction (the Move tool nudges the picked shape or tiles item). */
const ARROWS: Record<string, [number, number] | undefined> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))

/**
 * Collision shapes on the map: every visible collision layer's shapes (and, while one is edited, an entity's polygon
 * collider), plus the editor for them. Active with a shape tool (lib/canvasTools) while a collision layer is the active
 * layer and no entity is selected, or while Collider › Draw on map is on. Each tool does one thing:
 *  * Move: click a shape or a painted tiles item to pick it, drag it to move the whole of it (Shift: one axis; tiles move
 *    by whole tiles), arrow keys nudge it (Shift: a tile);
 *  * Resize: the picked shape (or the only one) shows its box; a rectangle (four points, edges horizontal and vertical)
 *    gets eight handles, and dragging one moves only those edges (the magnet puts them on grid lines), one undo step;
 *  * Edit points: drag a point, Alt+click a point to remove it, double-click an edge to add one;
 *  * Pen: click to place points (Shift keeps the new edge horizontal or vertical), click the first point to close the
 *    shape, double-click / Enter / right-click to finish an open line, Backspace or Undo (Ctrl/Cmd+Z) removes the last
 *    point and Redo puts it back, Esc cancels;
 *  * Rectangle shape: drag a rectangle (Shift: a square; the magnet puts its corners on grid lines), Esc cancels.
 * A new shape fills an empty shape of the layer (a CollisionShape just added to an Area; the picked one first), else it
 * is a new item; an entity's StaticBody holds one shape, so a new one replaces it. With Move and nothing picked, the arrow keys move the whole StaticBody or Area.
 * Delete removes the picked shape. Guides show while a point lines up with another collider's points; nothing snaps.
 */
export const KonvaShapes = React.memo(function KonvaShapes({
  index,
  activeLayerId,
  entities,
  selectedEntityId = null,
  mapWidth = 0,
  mapHeight = 0,
  tool = 'move',
  enabled = true,
  placing = false,
  setShapes,
  deleteItem,
  moveTiles,
  updateComponentProps,
  moveLayer,
  snapToGrid = false,
  visuals,
}: Props) {
  const { selectedShapeId, colliderEntityId } = usePolygonEdit()
  const groupRef = useRef<Konva.Group>(null)
  const [draft, setDraftPoints] = useState<ShapePoint[]>([])
  // Points taken back with Undo while drawing, put back by Redo (cleared when another point is placed).
  const redoPoints = useRef<ShapePoint[]>([])
  const setDraft = useCallback((points: ShapePoint[]) => {
    redoPoints.current = []
    setDraftPoints(points)
  }, [])
  const bindings = useBindings()
  // The editor stays alive behind other views: its keys only work while it is on screen.
  const shownRef = useViewActiveRef()
  const [pointer, setPointer] = useState<ShapePoint | null>(null)
  const [shiftDown, setShiftDown] = useState(false)
  // Shapes moved by a drag, shown until the drag ends and is committed.
  const [preview, setPreview] = useState<CollisionShape | null>(null)
  // The rectangle being dragged out with the Rectangle shape tool (map pixels).
  const [rectDraft, setRectDraft] = useState<{ a: ShapePoint; b: ShapePoint } | null>(null)
  // How far a dragged tiles item has moved (whole tiles), shown until the drag ends.
  const [tileShift, setTileShift] = useState<{ dCol: number; dRow: number } | null>(null)
  const drag = useRef<Drag | null>(null)
  // Something of the body is held: the whole map listens until it is let go.
  const [holding, setHolding] = useState(false)
  // Space + drag pans the view (handled by the canvas), so it never places a point.
  const spaceDown = useRef(false)

  const colliderEntity = enabled && colliderEntityId ? entities.find((e) => e.id === colliderEntityId) ?? null : null
  const activeNode = index.byId.get(activeLayerId ?? '')?.node
  // A StaticBody, or an entity's Area seen as one (lib/areaView).
  const activeLayer: CollisionLayerNode | null = useMemo(() => collisionTargetOf(index, activeLayerId, mapWidth), [index, activeLayerId, mapWidth])
  const activeTone = activeNode?.type === 'area' ? AREA_TONE : activeNode?.type === 'scatter' ? PLANT_TONE : BODY_TONE
  const activeIsBody = activeNode?.type === 'body'
  const activeShown = !!activeLayer && shown(index, activeLayer.id)
  const activeLocked = !!activeLayer && lockedNode(index, activeLayer.id)
  const collisionLayer = enabled && !colliderEntity ? activeLayer : null
  const shapeTool = isShapeTool(tool)
  const layerMode = collisionLayer !== null && shapeTool && !selectedEntityId
  const colliderMode = colliderEntity !== null && shapeTool
  const editable = colliderMode || (layerMode && !!activeLayer && activeShown && !activeLocked)
  const active = !placing && (colliderMode || layerMode)
  // The picked tiles item of the active collision layer (highlighted; Delete removes it).
  const pickedTiles = collisionLayer && collisionTileNodes(collisionLayer).some((g) => g.id === selectedShapeId) ? selectedShapeId : null

  // The collider mode ends when its entity goes away.
  useEffect(() => {
    if (enabled && colliderEntityId && !colliderEntity) polygonEditStore.set({ colliderEntityId: null })
  }, [enabled, colliderEntityId, colliderEntity])

  // A new target starts clean, except for an item of the new layer picked on the way (a click on an item's row in the
  // Scene panel picks the item and activates its layer in one go). Switching tools keeps the picked item.
  const targetKey = colliderEntity ? `e:${colliderEntity.id}` : collisionLayer ? `l:${collisionLayer.id}` : ''
  useEffect(() => {
    setDraft([])
    setPreview(null)
    drag.current = null
    const picked = polygonEditStore.get().selectedShapeId
    const keep = !colliderEntity && !!collisionLayer && collisionLayer.children.some((c) => c.id === picked)
    polygonEditStore.set({ selectedShapeId: keep ? picked : null, drawing: false })
  }, [targetKey]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    polygonEditStore.set({ drawing: draft.length > 0 })
  }, [draft.length])

  // Only the Pen draws: another tool drops a shape that is half drawn.
  useEffect(() => {
    if (tool !== 'pen') setDraft([])
    if (tool !== 'rectShape') setRectDraft(null)
  }, [tool, setDraft])

  /** The shapes being edited, in map pixels. */
  const shapes = useMemo<CollisionShape[]>(() => {
    if (colliderEntity) {
      const poly = colliderPolygon(colliderEntity.components.Collider)
      return poly.points ? [{ id: COLLIDER_SHAPE_ID, points: translatePoints(poly.points, colliderEntity.x, colliderEntity.y), closed: poly.closed !== false }] : []
    }
    return layerMode && activeLayer ? collisionShapeNodes(activeLayer) : []
  }, [colliderEntity, layerMode, activeLayer])
  const shownShapes = useMemo(() => (preview ? shapes.map((s) => (s.id === preview.id ? preview : s)) : shapes), [shapes, preview])

  /** Every collider point on the map, for the guides. */
  const anchors = useMemo<ShapePoint[]>(() => {
    const out: ShapePoint[] = []
    for (const l of index.layers) if (l.type === 'collision' && shown(index, l.id)) for (const s of collisionShapeNodes(l)) out.push(...s.points)
    for (const e of entities) {
      const c = e.components.Collider
      if (!c) continue
      const poly = colliderPolygon(c)
      if (poly.points) out.push(...translatePoints(poly.points, e.x, e.y))
      else {
        const r = colliderLocalRect(normalizeCollider(c))
        out.push(...rectCorners({ ...r, x: r.x + e.x, y: r.y + e.y }))
      }
    }
    return out
  }, [index, entities])

  const commit = useCallback(
    (next: CollisionShape[]) => {
      if (colliderEntity) {
        const shape = next[0]
        if (!shape) {
          updateComponentProps?.(colliderEntity.id, 'Collider', { shape: undefined, points: undefined, closed: undefined })
          return
        }
        const points = translatePoints(shape.points, -colliderEntity.x, -colliderEntity.y)
        updateComponentProps?.(colliderEntity.id, 'Collider', { shape: 'polygon', points, closed: shape.closed, ...polygonColliderBox(points) })
        return
      }
      if (!activeLayer) return
      setShapes?.(activeLayer.id, next)
    },
    [colliderEntity, activeLayer, setShapes, updateComponentProps]
  )

  /** Adds a drawn shape: an entity's one collider replaces the old one; the picked shape is filled while it is empty. */
  const addShape = useCallback(
    (points: ShapePoint[], closed: boolean) => {
      if (colliderEntity) {
        commit([{ id: COLLIDER_SHAPE_ID, points, closed }])
        polygonEditStore.set({ selectedShapeId: COLLIDER_SHAPE_ID })
        return
      }
      // The picked shape while it is empty, else the first empty one (a CollisionShape just added in the Scene panel). A
      // StaticBody of an entity has one shape: the new one takes its place.
      const empty = activeIsBody ? shapes[0] : shapes.find((x) => x.id === selectedShapeId && x.points.length === 0) ?? shapes.find((x) => x.points.length === 0)
      const shape: CollisionShape = { ...(empty ?? {}), id: empty?.id ?? newShapeId(), points, closed }
      commit(empty ? shapes.map((x) => (x.id === empty.id ? shape : x)) : [...shapes, shape])
      polygonEditStore.set({ selectedShapeId: shape.id })
    },
    [colliderEntity, shapes, selectedShapeId, commit, activeIsBody]
  )

  const finish = useCallback(
    (closed: boolean, points: ShapePoint[] = draft) => {
      const pts = dedupePoints(points)
      setDraft([])
      if (pts.length < (closed ? 3 : 2)) return
      addShape(pts, closed)
    },
    [draft, addShape, setDraft]
  )

  /** A corner of a rectangle being drawn: on grid lines with the magnet, else whole pixels. */
  const rectPoint = (p: ShapePoint): ShapePoint => (snapToGrid ? { x: Math.round(p.x / 32) * 32, y: Math.round(p.y / 32) * 32 } : roundPoint(p))
  /** The far corner from `a` for the pointer at `p` (Shift: a square). */
  const rectEnd = (a: ShapePoint, p: ShapePoint, square: boolean): ShapePoint => {
    const b = rectPoint(p)
    if (!square) return b
    const size = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))
    return { x: a.x + Math.sign(b.x - a.x || 1) * size, y: a.y + Math.sign(b.y - a.y || 1) * size }
  }

  const scale = () => groupRef.current?.getStage()?.scaleX() || 1
  const worldPointer = (): ShapePoint | null => {
    const p = groupRef.current?.getRelativePointerPosition()
    return p ? { x: p.x, y: p.y } : null
  }
  /** Where a click / drag puts a point: whole pixels, Shift-locked to the axis through `from`. */
  const placeAt = (raw: ShapePoint, shift: boolean, from: ShapePoint | null) => roundPoint(shift && from ? lockAxis(from, raw) : raw)

  /** The shown tiles item of the active collision layer with a painted cell under the point (Move picks and drags it). */
  const tilesItemAt = (p: ShapePoint): string | null => {
    if (!collisionLayer || mapWidth <= 0) return null
    const col = Math.floor(p.x / 32)
    const row = Math.floor(p.y / 32)
    if (col < 0 || row < 0 || col >= mapWidth || (mapHeight > 0 && row >= mapHeight)) return null
    const cell = cellAt(collisionLayer, col, row, mapWidth)
    const id = cell ? cellGroupId(collisionLayerLike(collisionLayer), cell) : null
    return id && collisionTileNodes(collisionLayer).find((t) => t.id === id)?.visible !== false ? id : null
  }

  /** The shape the Resize tool works on: the picked one, else the only shape there is. */
  const drawnShapes = shapes.filter((x) => x.points.length > 0)
  const resizeTarget = tool === 'resize' ? (drawnShapes.find((x) => x.id === selectedShapeId) ?? (drawnShapes.length === 1 ? drawnShapes[0] : null)) : null
  const resizeRect = resizeTarget ? shapeRect(resizeTarget) : null
  /** The Resize handle under `p` (only a rectangle has them). */
  const handleAt = (p: ShapePoint): Handle | null => {
    if (!resizeRect) return null
    const tol = 7 / scale()
    for (const h of HANDLES) {
      const at = handlePoint(resizeRect, h)
      if (Math.abs(at.x - p.x) <= tol && Math.abs(at.y - p.y) <= tol) return h
    }
    return null
  }

  /** The cursor for what a click at `p` would do with the tool. */
  const cursorAt = (p: ShapePoint): string => {
    if (!editable) return 'not-allowed'
    if (tool === 'resize') {
      const h = handleAt(p)
      return h ? RESIZE_CURSORS[h] : hitShape(shapes, p, 6 / scale()) ? 'pointer' : TOOL_CURSORS.resize
    }
    if (tool === 'pen') return draft.length >= 3 && closesAt(draft, p, 8 / scale()) ? PEN_CLOSE_CURSOR : TOOL_CURSORS.pen
    if (tool === 'rectShape') return TOOL_CURSORS.rectShape
    const tol = 6 / scale()
    if (tool === 'points') return hitVertex(shapes, p, tol) ? TOOL_CURSORS.hand : hitEdge(shapes, p, tol) ? 'copy' : TOOL_CURSORS.points
    return hitVertex(shapes, p, tol) || hitShape(shapes, p, tol) || tilesItemAt(p) ? MOVE_CURSOR : TOOL_CURSORS.move
  }
  const cursorRef = useRef('')
  const setCursor = (stage: Konva.Stage | null, cursor: string) => {
    if (cursorRef.current === cursor) return
    cursorRef.current = cursor
    setStageCursor(stage, cursor)
  }

  const onMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const raw = worldPointer()
    if (!raw || !editable) return
    const s = scale()
    const tol = 6 / s
    if (e.evt.button === 2) {
      if (draft.length) finish(false)
      return
    }
    if (e.evt.button !== 0 || spaceDown.current) return
    if (tool === 'pen') {
      if (!draft.length) setDraft([roundPoint(raw)])
      else if (closesAt(draft, raw, 8 / s)) finish(true)
      else setDraft([...draft, placeAt(raw, e.evt.shiftKey, draft[draft.length - 1])])
      return
    }
    if (tool === 'rectShape') {
      const a = rectPoint(raw)
      drag.current = { kind: 'rect', start: a }
      setRectDraft({ a, b: a })
      return
    }
    if (tool === 'resize') {
      const h = handleAt(raw)
      if (h && resizeTarget && resizeRect) {
        polygonEditStore.set({ selectedShapeId: resizeTarget.id })
        drag.current = { kind: 'resize', shapeId: resizeTarget.id, handle: h, start: resizeRect, moved: false }
        // Shown as the preview from the start, so letting go always redraws (the size label goes away).
        setPreview(resizeTarget)
        return
      }
      polygonEditStore.set({ selectedShapeId: hitShape(shapes, raw, tol) ?? null })
      return
    }
    const v = hitVertex(shapes, raw, tol)
    if (tool === 'points') {
      if (v) {
        const shape = shapes.find((x) => x.id === v.shapeId)!
        if (e.evt.altKey) {
          const next = removePoint(shape, v.index)
          commit(next ? shapes.map((x) => (x.id === shape.id ? next : x)) : shapes.filter((x) => x.id !== shape.id))
          return
        }
        polygonEditStore.set({ selectedShapeId: shape.id })
        drag.current = { kind: 'vertex', shapeId: shape.id, index: v.index, start: shape.points[v.index], moved: false }
        return
      }
      polygonEditStore.set({ selectedShapeId: hitShape(shapes, raw, tol) ?? null })
      return
    }
    // Move: a shape (anywhere on it, its points included), else a painted tiles item, else nothing.
    const hit = v?.shapeId ?? hitShape(shapes, raw, tol)
    if (hit) {
      polygonEditStore.set({ selectedShapeId: hit })
      drag.current = { kind: 'shape', shapeId: hit, start: raw, moved: false }
      setHolding(true)
      return
    }
    const group = tilesItemAt(raw)
    if (group) {
      polygonEditStore.set({ selectedShapeId: group })
      drag.current = { kind: 'tiles', groupId: group, start: raw, dCol: 0, dRow: 0, moved: false }
      setHolding(true)
      return
    }
    polygonEditStore.set({ selectedShapeId: null })
  }

  const onMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const raw = worldPointer()
    if (!raw) return
    setPointer(raw)
    setShiftDown(e.evt.shiftKey)
    const d = drag.current
    if (!d) {
      setCursor(e.target.getStage(), cursorAt(raw))
      return
    }
    if (d.kind === 'rect') {
      setRectDraft({ a: d.start, b: rectEnd(d.start, raw, e.evt.shiftKey) })
      return
    }
    if (d.kind === 'tiles') {
      const to = e.evt.shiftKey ? lockAxis(d.start, raw) : raw
      const dCol = Math.floor(to.x / 32) - Math.floor(d.start.x / 32)
      const dRow = Math.floor(to.y / 32) - Math.floor(d.start.y / 32)
      if (dCol === d.dCol && dRow === d.dRow) return
      d.dCol = dCol
      d.dRow = dRow
      d.moved = true
      setTileShift({ dCol, dRow })
      return
    }
    const shape = shapes.find((x) => x.id === d.shapeId)
    if (!shape) return
    if (d.kind === 'resize') {
      const next = resizeArea(d.start, d.handle, raw, snapToGrid, currentGrid())
      if (!d.moved && next.x === d.start.x && next.y === d.start.y && next.w === d.start.w && next.h === d.start.h) return
      d.moved = true
      setPreview(resizeRectShape(shape, next))
      setCursor(e.target.getStage(), RESIZE_CURSORS[d.handle])
      return
    }
    if (d.kind === 'vertex') {
      const p = placeAt(raw, e.evt.shiftKey, d.start)
      if (!d.moved && p.x === d.start.x && p.y === d.start.y) return
      d.moved = true
      setPreview({ ...shape, points: shape.points.map((q, i) => (i === d.index ? p : q)) })
    } else {
      const to = placeAt(raw, e.evt.shiftKey, d.start)
      const dx = Math.round(to.x - d.start.x)
      const dy = Math.round(to.y - d.start.y)
      if (!d.moved && dx === 0 && dy === 0) return
      d.moved = true
      setPreview({ ...shape, points: translatePoints(shape.points, dx, dy) })
    }
  }

  // A drag ends wherever the mouse is let go.
  useEffect(() => {
    if (!active) return
    const up = () => {
      const d = drag.current
      drag.current = null
      setHolding(false)
      if (d?.kind === 'rect') {
        setRectDraft(null)
        const r = rectDraft
        if (r && r.a.x !== r.b.x && r.a.y !== r.b.y) {
          const [x0, x1] = [Math.min(r.a.x, r.b.x), Math.max(r.a.x, r.b.x)]
          const [y0, y1] = [Math.min(r.a.y, r.b.y), Math.max(r.a.y, r.b.y)]
          addShape([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], true)
        }
        return
      }
      if (d?.kind === 'tiles') {
        if (d.moved && (d.dCol || d.dRow) && collisionLayer) moveTiles?.(collisionLayer.id, d.groupId, d.dCol, d.dRow)
        setTileShift(null)
        return
      }
      if (d?.moved && preview) commit(shapes.map((s) => (s.id === preview.id ? preview : s)))
      setPreview(null)
    }
    window.addEventListener('mouseup', up)
    return () => window.removeEventListener('mouseup', up)
  }, [active, preview, shapes, commit, collisionLayer, moveTiles, rectDraft, addShape])

  const onDblClick = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (!editable || e.evt.button !== 0 || tool === 'move' || tool === 'resize') return
    if (draft.length) {
      // Konva reports two quick clicks anywhere as a double-click: only finish when both landed on the same spot
      // (otherwise fast clicking would end the line early).
      const a = draft[draft.length - 1]
      const b = draft[draft.length - 2]
      if (b && Math.hypot(a.x - b.x, a.y - b.y) <= 4 / scale()) finish(false)
      return
    }
    const raw = worldPointer()
    if (!raw || tool !== 'points') return
    const edge = hitEdge(shapes, raw, 6 / scale())
    if (!edge || hitVertex(shapes, raw, 6 / scale())) return
    const shape = shapes.find((x) => x.id === edge.shapeId)!
    commit(shapes.map((x) => (x.id === shape.id ? insertPoint(shape, edge.index, roundPoint(raw)) : x)))
  }

  // Keys while the editor is active (before the editor's own shortcuts, which would act on layers or entities).
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (!shownRef.current) return
      if (e.key === 'Shift') setShiftDown(e.type === 'keydown')
      if (e.key === ' ') spaceDown.current = e.type === 'keydown'
      if (e.type !== 'keydown' || isTyping(e.target) || (ARROWS[e.key] && keepsArrows(e.target))) return
      let handled = true
      const actions = matchActions(e, bindings)
      if (draft.length && actions.includes('edit.undo')) {
        // Undo while drawing takes back the last point (the first one too, which ends the drawing).
        redoPoints.current = [...redoPoints.current, draft[draft.length - 1]]
        setDraftPoints(draft.slice(0, -1))
      } else if (redoPoints.current.length && actions.includes('edit.redo')) {
        const back = redoPoints.current[redoPoints.current.length - 1]
        redoPoints.current = redoPoints.current.slice(0, -1)
        setDraftPoints([...draft, back])
      } else if (draft.length && e.key === 'Enter') finish(false)
      else if (draft.length && e.key === 'Escape') setDraft([])
      else if (rectDraft && e.key === 'Escape') {
        drag.current = null
        setRectDraft(null)
      }
      else if (draft.length && e.key === 'Backspace') setDraft(draft.slice(0, -1))
      else if (!draft.length && selectedShapeId && editable && (e.key === 'Delete' || e.key === 'Backspace')) {
        commit(shapes.filter((s) => s.id !== selectedShapeId))
        polygonEditStore.set({ selectedShapeId: null })
      } else if (!draft.length && tool === 'move' && selectedShapeId && editable && ARROWS[e.key]) {
        const [ax, ay] = ARROWS[e.key] ?? [0, 0]
        const shape = shapes.find((x) => x.id === selectedShapeId)
        if (shape) {
          const step = e.shiftKey ? 32 : 1
          commit(shapes.map((x) => (x.id === shape.id ? { ...x, points: translatePoints(x.points, ax * step, ay * step) } : x)))
        } else if (collisionLayer && pickedTiles) moveTiles?.(collisionLayer.id, pickedTiles, ax, ay)
        else handled = false
      } else if (!draft.length && tool === 'move' && !selectedShapeId && editable && ARROWS[e.key] && collisionLayer && moveLayer) {
        // Nothing picked: the whole StaticBody / Area (by whole tiles when it has painted tiles, so they stay with the shapes).
        const [ax, ay] = ARROWS[e.key] ?? [0, 0]
        const hasTiles = Object.keys(collisionLayer.data ?? {}).length > 0
        const step = hasTiles || e.shiftKey ? 32 : 1
        moveLayer(collisionLayer.id, ax * step, ay * step)
      } else if (!draft.length && e.key === 'Escape' && selectedShapeId) polygonEditStore.set({ selectedShapeId: null })
      else if (!draft.length && e.key === 'Escape' && colliderEntity) polygonEditStore.set({ colliderEntityId: null })
      else handled = false
      if (handled) {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keyup', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('keyup', onKey, true)
    }
  }, [active, draft, rectDraft, selectedShapeId, editable, shapes, commit, finish, colliderEntity, tool, collisionLayer, pickedTiles, moveTiles, moveLayer, bindings, setDraft, shownRef])

  // The point the guides are for: the dragged point, or where the next click would put one.
  const d = drag.current
  const live: ShapePoint | null =
    d?.kind === 'vertex' && preview ? preview.points[d.index] : draft.length && pointer ? placeAt(pointer, shiftDown, draft[draft.length - 1]) : null
  const guides = useMemo<Guide[]>(() => {
    if (!live) return []
    const own = d?.kind === 'vertex' ? d.start : null
    const pool = [...anchors.filter((a) => !own || a.x !== own.x || a.y !== own.y), ...draft]
    return alignmentGuides(pool, live, 5 / (groupRef.current?.getStage()?.scaleX() || 1))
  }, [live?.x, live?.y, anchors, draft, d]) // eslint-disable-line react-hooks/exhaustive-deps

  const otherLayers = useMemo(() => index.layers.filter((l): l is CollisionLayerNode => l.type === 'collision' && shown(index, l.id) && (!layerMode || l.id !== activeLayerId)), [index, activeLayerId, layerMode])
  // Every shown Area: its tiles always, its shapes unless it is the one being edited.
  const areas = useMemo(() => shownAreas(index, mapWidth, shown), [index, mapWidth])
  const pickedCells = useMemo(() => (collisionLayer && pickedTiles && mapWidth > 0 ? tileGroupCells(collisionLayerLike(collisionLayer), pickedTiles, mapWidth) : []), [collisionLayer, pickedTiles, mapWidth])

  // Delete removes the picked tiles item (with either brush); the shape editor's own keys handle shapes.
  useEffect(() => {
    if (!collisionLayer || !pickedTiles || activeLocked) return
    const onKey = (e: KeyboardEvent) => {
      if (!shownRef.current || isTyping(e.target) || (e.key !== 'Delete' && e.key !== 'Backspace')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      deleteItem?.(pickedTiles)
      polygonEditStore.set({ selectedShapeId: null })
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [collisionLayer, pickedTiles, activeLocked, deleteItem, shownRef])
  // What Move can grab: the shapes (a line with some room around it) and the painted tiles of the body being edited.
  const ownHit = useCallback(
    (context: Konva.Context, node: Konva.Shape) => {
      const ctx = context._context as CanvasRenderingContext2D
      ctx.save()
      ctx.translate(-node.x(), -node.y())
      ctx.fillStyle = ctx.strokeStyle = node.colorKey
      ctx.lineWidth = 12 / (node.getStage()?.scaleX() || 1)
      for (const shape of shapes) {
        if (shape.points.length === 0) continue
        ctx.beginPath()
        shape.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
        if (shape.closed) {
          ctx.closePath()
          ctx.fill()
        }
        ctx.stroke()
      }
      const cells = collisionLayer && mapWidth > 0 ? shownCollisionCells(collisionLayer) : null
      if (collisionLayer && cells)
        for (const key of Object.keys(cells)) {
          const at = cellPos(collisionLayer, key, mapWidth)
          if (at) ctx.fillRect(at.col * 32, at.row * 32, 32, 32)
        }
      ctx.restore()
    },
    [shapes, collisionLayer, mapWidth]
  )
  const closable = draft.length >= 3 && pointer !== null && closesAt(draft, pointer, 8 / (groupRef.current?.getStage()?.scaleX() || 1))

  return (
    <Group ref={groupRef}>
      <Shape
        listening={false}
        perfectDrawEnabled={false}
        sceneFunc={(context, node) => {
          const ctx = context._context as CanvasRenderingContext2D
          const s = node.getStage()?.scaleX() || 1
          const path = (pts: readonly ShapePoint[], closed: boolean) => {
            ctx.beginPath()
            pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
            if (closed) ctx.closePath()
          }
          const drawShape = (shape: CollisionShape, alpha: number, selected: boolean, tone = BODY_TONE) => {
            ctx.save()
            ctx.globalAlpha = alpha
            path(shape.points, shape.closed)
            if (shape.closed) {
              ctx.fillStyle = tone.fill
              ctx.fill()
            }
            ctx.lineWidth = (shape.closed ? 1.5 : 2.5) / s
            ctx.strokeStyle = selected ? SELECTED : tone.stroke
            ctx.stroke()
            ctx.restore()
          }
          const handle = (p: ShapePoint, size: number, fill: string) => {
            const h = size / s
            ctx.fillStyle = fill
            ctx.fillRect(p.x - h / 2, p.y - h / 2, h, h)
            ctx.lineWidth = 1 / s
            ctx.strokeStyle = 'rgba(0,0,0,0.8)'
            ctx.strokeRect(p.x - h / 2, p.y - h / 2, h, h)
          }

          const sizeLabel = (label: string, lx: number, ly: number) => {
            ctx.save()
            ctx.font = `${11 / s}px sans-serif`
            const tw = ctx.measureText(label).width
            ctx.fillStyle = 'rgba(0,0,0,0.75)'
            ctx.fillRect(lx, ly, tw + 8 / s, 16 / s)
            ctx.fillStyle = '#fff'
            ctx.textBaseline = 'middle'
            ctx.fillText(label, lx + 4 / s, ly + 8 / s)
            ctx.restore()
          }

          // How far an Area is drawn from where it is: its entity (or a Node holding it) is being dragged. Shapes follow
          // the anchor to the pixel, tiles by the whole tiles the anchor's tile moves.
          const v = visuals?.current
          const areaShift = (a: (typeof areas)[number]) => {
            const at = v ? drawnAnchor(v, a.entityId, a.anchor.x, a.anchor.y) : a.anchor
            if (at.x === a.anchor.x && at.y === a.anchor.y) return { dx: 0, dy: 0, dc: 0, dr: 0 }
            const from = anchorTileOf(a.anchor.x, a.anchor.y)
            const to = anchorTileOf(at.x, at.y)
            return { dx: at.x - a.anchor.x, dy: at.y - a.anchor.y, dc: to.col - from.col, dr: to.row - from.row }
          }
          // The Areas' painted tiles: light blue with a dot in the middle.
          if (mapWidth > 0) {
            ctx.save()
            for (const a of areas) {
              const cells = shownCollisionCells(a.view)
              if (!cells) continue
              const { dc, dr } = areaShift(a)
              ctx.globalAlpha = active && !(layerMode && a.id === activeLayerId) ? 0.5 : 1
              for (const key of Object.keys(cells)) {
                const at = cellPos(a.view, key, mapWidth)
                if (!at) continue
                const x = (at.col + dc) * 32
                const y = (at.row + dr) * 32
                ctx.fillStyle = AREA_FILL
                ctx.fillRect(x, y, 32, 32)
                ctx.lineWidth = 1 / s
                ctx.strokeStyle = AREA_STROKE
                ctx.strokeRect(x + 0.5 / s, y + 0.5 / s, 32 - 1 / s, 32 - 1 / s)
                ctx.beginPath()
                ctx.arc(x + 16, y + 16, Math.max(2.5, 2 / s), 0, Math.PI * 2)
                ctx.fillStyle = AREA_DOT
                ctx.fill()
              }
            }
            ctx.restore()
          }
          // The painted cells of the active Scatter, with their outer edge.
          if (activeNode?.type === 'scatter' && activeLayer && activeShown && mapWidth > 0) {
            const tiles = new Map(Object.keys(activeLayer.data ?? {}).flatMap((key) => {
              const at = cellPos(activeLayer, key, mapWidth)
              return at ? [[`${at.col},${at.row}`, at] as const] : []
            }))
            const cell = cellSizeOf(activeNode)
            ctx.save()
            ctx.fillStyle = PLANT_FILL
            ctx.beginPath()
            for (const { col, row } of tiles.values()) {
              const x = col * cell
              const y = row * cell
              ctx.fillRect(x, y, cell, cell)
              if (!tiles.has(`${col},${row - 1}`)) { ctx.moveTo(x, y); ctx.lineTo(x + cell, y) }
              if (!tiles.has(`${col},${row + 1}`)) { ctx.moveTo(x, y + cell); ctx.lineTo(x + cell, y + cell) }
              if (!tiles.has(`${col - 1},${row}`)) { ctx.moveTo(x, y); ctx.lineTo(x, y + cell) }
              if (!tiles.has(`${col + 1},${row}`)) { ctx.moveTo(x + cell, y); ctx.lineTo(x + cell, y + cell) }
            }
            ctx.lineWidth = 1.5 / s
            ctx.strokeStyle = PLANT_STROKE
            ctx.stroke()
            ctx.restore()
          }
          // The picked tiles item: its cells outlined (where they are going while they are dragged).
          if (pickedCells.length > 0 && activeShown) {
            ctx.save()
            ctx.lineWidth = 2 / s
            ctx.strokeStyle = SELECTED
            ctx.fillStyle = 'rgba(251,191,36,0.18)'
            const shift = tileShift ?? { dCol: 0, dRow: 0 }
            for (const at of pickedCells) {
              const x = (at.col + shift.dCol) * 32
              const y = (at.row + shift.dRow) * 32
              ctx.fillRect(x, y, 32, 32)
              ctx.strokeRect(x + 1 / s, y + 1 / s, 32 - 2 / s, 32 - 2 / s)
            }
            ctx.restore()
          }
          // A StaticBody inside a Node that is being dragged goes along with it.
          for (const l of otherLayers) {
            const carried = v?.carry?.layers?.has(l.id) ? v.carry : null
            ctx.save()
            if (carried) ctx.translate(carried.dx, carried.dy)
            for (const shape of collisionShapeNodes(l)) if (shape.visible !== false) drawShape(shape, active ? 0.45 : 1, !layerMode && shape.id === selectedShapeId)
            ctx.restore()
          }
          for (const a of areas) {
            if (layerMode && a.id === activeLayerId) continue
            const { dx, dy } = areaShift(a)
            ctx.save()
            if (dx || dy) ctx.translate(dx, dy)
            for (const shape of collisionShapeNodes(a.view)) if (shape.visible !== false) drawShape(shape, active ? 0.45 : 1, false, AREA_TONE)
            ctx.restore()
          }
          for (const shape of layerMode && !activeShown ? [] : shownShapes) {
            const sel = shape.id === selectedShapeId
            // A hidden shape is not drawn unless it is the one being edited.
            if ((shape as { visible?: boolean }).visible === false && !sel) continue
            drawShape(shape, 1, sel, activeTone)
            // Points get handles with the tools that work on points; Move shows the picked shape's box instead, Resize the
            // box of its shape with eight handles when it is a rectangle (just the box, dashed, when it is not).
            if (active && tool === 'resize') {
              if (shape.id !== resizeTarget?.id) continue
              const r = shapeRect(shape)
              const b = r ?? shapeBounds(shape)
              if (!b) continue
              ctx.save()
              if (!r) ctx.setLineDash([5 / s, 4 / s])
              ctx.lineWidth = 1.5 / s
              ctx.strokeStyle = SELECTED
              ctx.strokeRect(b.x, b.y, b.w, b.h)
              ctx.restore()
              if (r) for (const h of HANDLES) handle(handlePoint(r, h), 9, '#fff')
              // The size while it is dragged.
              if (r && drag.current?.kind === 'resize') sizeLabel(`${r.w} × ${r.h}`, r.x + r.w + 6 / s, r.y + r.h + 6 / s)
            } else if (active && tool !== 'move') for (const p of shape.points) handle(p, sel ? 7 : 5, sel ? SELECTED : '#fff')
            else if (active && sel && shape.points.length > 1) {
              const xs = shape.points.map((p) => p.x)
              const ys = shape.points.map((p) => p.y)
              const pad = 4 / s
              ctx.save()
              ctx.setLineDash([5 / s, 4 / s])
              ctx.lineWidth = 1 / s
              ctx.strokeStyle = SELECTED
              ctx.strokeRect(Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) - Math.min(...xs) + 2 * pad, Math.max(...ys) - Math.min(...ys) + 2 * pad)
              ctx.restore()
            }
          }

          // The shape being drawn and the edge to the pointer.
          if (draft.length) {
            ctx.save()
            path(draft, false)
            ctx.lineWidth = 2 / s
            ctx.strokeStyle = SELECTED
            ctx.stroke()
            if (live) {
              ctx.beginPath()
              ctx.moveTo(draft[draft.length - 1].x, draft[draft.length - 1].y)
              ctx.lineTo(closable ? draft[0].x : live.x, closable ? draft[0].y : live.y)
              ctx.setLineDash([6 / s, 4 / s])
              ctx.stroke()
            }
            ctx.restore()
            draft.forEach((p, i) => handle(p, i === 0 ? (closable ? 11 : 8) : 6, i === 0 ? (closable ? '#4ade80' : SELECTED) : '#fff'))
          }

          // The rectangle being dragged out, with its size.
          if (rectDraft) {
            const { a, b } = rectDraft
            ctx.save()
            ctx.fillStyle = activeTone.fill
            ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
            ctx.lineWidth = 2 / s
            ctx.strokeStyle = SELECTED
            ctx.setLineDash([6 / s, 4 / s])
            ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
            ctx.restore()
            sizeLabel(`${Math.abs(b.x - a.x)} × ${Math.abs(b.y - a.y)}`, Math.max(a.x, b.x) + 6 / s, Math.max(a.y, b.y) + 6 / s)
            handle(a, 6, SELECTED)
            handle(b, 6, '#fff')
          }

          // Alignment guides: from the collider point to the live point, solid when exactly in line.
          for (const g of guides) {
            if (!live) break
            ctx.save()
            ctx.beginPath()
            const pad = 24 / s
            if (g.axis === 'x') {
              ctx.moveTo(g.value, Math.min(g.from.y, live.y) - pad)
              ctx.lineTo(g.value, Math.max(g.from.y, live.y) + pad)
            } else {
              ctx.moveTo(Math.min(g.from.x, live.x) - pad, g.value)
              ctx.lineTo(Math.max(g.from.x, live.x) + pad, g.value)
            }
            ctx.lineWidth = 1 / s
            ctx.strokeStyle = g.exact ? GUIDE_EXACT : GUIDE_NEAR
            if (!g.exact) ctx.setLineDash([4 / s, 3 / s])
            ctx.stroke()
            ctx.restore()
            const m = 4 / s
            ctx.beginPath()
            ctx.moveTo(g.from.x - m, g.from.y - m)
            ctx.lineTo(g.from.x + m, g.from.y + m)
            ctx.moveTo(g.from.x + m, g.from.y - m)
            ctx.lineTo(g.from.x - m, g.from.y + m)
            ctx.lineWidth = 1.5 / s
            ctx.strokeStyle = g.exact ? GUIDE_EXACT : GUIDE_NEAR
            ctx.stroke()
          }
        }}
      />
      {/* Takes every click on the map while the shape editor is on (panning with the middle button / Space still works). With
          Move only the body's own shapes and tiles are in the way: anywhere else a click picks what is under it. */}
      {active && (
        <Rect
          name="shape-editor"
          hitFunc={tool === 'move' && !holding ? ownHit : undefined}
          x={-100000}
          y={-100000}
          width={200000}
          height={200000}
          fill="rgba(0,0,0,0)"
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onDblClick={onDblClick}
          onMouseEnter={(e) => {
            const p = worldPointer()
            setCursor(e.target.getStage(), p ? cursorAt(p) : TOOL_CURSORS[tool])
          }}
          onMouseLeave={(e) => {
            setPointer(null)
            setCursor(e.target.getStage(), '')
          }}
        />
      )}
    </Group>
  )
})
