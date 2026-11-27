// An entity's Area or StaticBody as the collision tools see it: a collision layer in map pixels. An Area stores its painted
// tiles as offsets from the tile of its entity's anchor ("dc,dr") and its shapes relative to the anchor (a StaticBody holds
// one shape and no tiles), so the Collision panel, the shape editor (Move, Resize, Edit points, Pen) and the paint tools
// get a view with map-indexed cells and absolute points, and what they make of it is written back (`areaFromView`).
// Tiles that fall off the map stay in the Area untouched.

import { anchorTileOf } from '../../../shared/engine/triggerAreas'
import type { AreaCells, AreaNode, BodyNode, CollisionLayerNode, CollisionShapeNode, NodeCells, SceneNode, ShapeBox } from '../../../shared/sceneTree'
import type { ShapePoint } from '../../../shared/collisionShapes'
import { locate, updateNode } from '../../../shared/sceneTree'
import type { SceneIndex } from './sceneIndex'

export interface Anchor {
  x: number
  y: number
}

/** The four corners of a box shape (relative to the anchor), clockwise from the top left. */
export function boxPoints(box: ShapeBox): ShapePoint[] {
  const { width: w, height: h, offsetX: ox, offsetY: oy } = box
  return [
    { x: ox - w / 2, y: oy - h },
    { x: ox + w / 2, y: oy - h },
    { x: ox + w / 2, y: oy },
    { x: ox - w / 2, y: oy },
  ]
}

/** An entity's node the collision tools edit like a StaticBody of the map: an Area, or the entity's own StaticBody. */
export type ShapeHost = AreaNode | BodyNode

export const isShapeHost = (node: SceneNode | undefined): node is ShapeHost => node?.type === 'area' || node?.type === 'body'

/** The box of a closed axis-aligned rectangle of four points (relative to its anchor), else null. */
export function rectBox(points: readonly ShapePoint[], closed: boolean): ShapeBox | null {
  if (!closed || points.length !== 4) return null
  const xs = [...new Set(points.map((p) => p.x))]
  const ys = [...new Set(points.map((p) => p.y))]
  if (xs.length !== 2 || ys.length !== 2) return null
  // Every edge is horizontal or vertical (no bow tie).
  for (let i = 0; i < 4; i++) {
    const a = points[i]
    const b = points[(i + 1) % 4]
    if (a.x !== b.x && a.y !== b.y) return null
  }
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)]
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)]
  return { width: x1 - x0, height: y1 - y0, offsetX: (x0 + x1) / 2, offsetY: y1 }
}

const shift = (points: readonly ShapePoint[], dx: number, dy: number): ShapePoint[] => points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }))
const samePoints = (a: readonly ShapePoint[], b: readonly ShapePoint[]) => a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y)

const views = new WeakMap<ShapeHost, { key: string; view: CollisionLayerNode }>()

/** The Area (or StaticBody) of an entity anchored at `anchor` as a collision layer of a map `mapWidth` tiles across (cached per node). */
export function areaView(area: ShapeHost, anchor: Anchor, mapWidth: number): CollisionLayerNode {
  const key = `${anchor.x},${anchor.y},${mapWidth}`
  const hit = views.get(area)
  if (hit && hit.key === key) return hit.view
  const at = anchorTileOf(anchor.x, anchor.y)
  const data: NodeCells = {}
  for (const [k, cell] of Object.entries((area.type === 'area' && area.cells) || {})) {
    const [dc, dr] = k.split(',').map(Number)
    const col = at.col + dc
    const row = at.row + dr
    if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || row < 0 || col >= mapWidth) continue
    data[row * mapWidth + col] = { tilesetId: '__collision__', x: 0, y: 0, ...(cell.group !== undefined ? { group: cell.group } : {}) }
  }
  const children = area.children.map((c): SceneNode => {
    if (c.type !== 'collisionShape') return c
    const { box, ...rest } = c
    const points = box ? boxPoints(box) : c.points
    return { ...rest, points: shift(points, anchor.x, anchor.y), closed: box ? true : c.closed }
  })
  const { cells: _cells, ...base } = area as AreaNode
  const view: CollisionLayerNode = { ...base, type: 'collision', data, children }
  views.set(area, { key, view })
  return view
}

/**
 * The Area (or StaticBody) after its view was edited: cells back to anchor offsets (the Area's tiles off the map kept),
 * shapes back to anchor-relative points. A box shape stays a box while it is still an axis-aligned rectangle (moved or
 * resized); one whose points made it anything else becomes its points. A StaticBody never takes cells.
 */
export function areaFromView<T extends ShapeHost>(view: CollisionLayerNode, area: T, anchor: Anchor, mapWidth: number): T {
  if (mapWidth <= 0) return area
  if (area.type === 'body') return { ...area, ...withoutData(view), type: 'body', children: childrenFromView(view, area, anchor) } as T
  const at = anchorTileOf(anchor.x, anchor.y)
  const cells: AreaCells = {}
  // Tiles the view could not show (left of, above or right of the map) are not the view's to drop.
  for (const [k, cell] of Object.entries(area.cells ?? {})) {
    const [dc, dr] = k.split(',').map(Number)
    const col = at.col + dc
    const row = at.row + dr
    if (col < 0 || row < 0 || col >= mapWidth) cells[k] = cell
  }
  for (const [k, cell] of Object.entries(view.data ?? {})) {
    const idx = Number(k)
    if (!Number.isInteger(idx) || idx < 0) continue
    const col = idx % mapWidth
    const row = Math.floor(idx / mapWidth)
    cells[`${col - at.col},${row - at.row}`] = cell.group !== undefined ? { group: cell.group } : {}
  }
  const next: AreaNode = { ...area, ...withoutData(view), type: 'area', children: childrenFromView(view, area, anchor) }
  if (Object.keys(cells).length > 0) next.cells = cells
  else delete next.cells
  return next as T
}

function withoutData(view: CollisionLayerNode) {
  const { data: _data, type: _type, children: _children, ...rest } = view
  return rest
}

function childrenFromView(view: CollisionLayerNode, host: ShapeHost, anchor: Anchor): SceneNode[] {
  const before = new Map(host.children.map((c) => [c.id, c]))
  return view.children.map((c): SceneNode => {
    if (c.type !== 'collisionShape') return c
    const old = before.get(c.id) as CollisionShapeNode | undefined
    const points = shift(c.points, -anchor.x, -anchor.y)
    if (old?.type === 'collisionShape') {
      const was = old.box ? boxPoints(old.box) : old.points
      if (samePoints(was, points) && (old.box ? c.closed : c.closed === old.closed) && c.name === old.name && c.visible === old.visible && c.locked === old.locked) return old
    }
    const { box: _box, ...rest } = c
    // A box that is still a rectangle stays a box (its Collider / Area stays a plain box, not a polygon).
    const box = old?.box ? rectBox(points, c.closed) : null
    return box ? { ...rest, points: [], closed: true, box } : { ...rest, points }
  })
}

/** The entity anchor an Area or StaticBody node belongs to (its parent), from the raw tree. */
export function areaAnchorIn(nodes: readonly SceneNode[], id: string): Anchor | null {
  const at = locate(nodes, id)
  if (!isShapeHost(at?.node)) return null
  const parent = at.parent
  return parent && parent.type === 'entity' ? { x: parent.x, y: parent.y } : null
}

/** The collision layer the collision tools work on for the active layer id: the map's StaticBody itself, or the view of an entity's Area or StaticBody. */
export function collisionTargetOf(index: SceneIndex, id: string | null | undefined, mapWidth: number): CollisionLayerNode | null {
  const entry = id ? index.byId.get(id) : undefined
  if (!entry) return null
  if (entry.node.type === 'collision') return entry.node
  if (!isShapeHost(entry.node)) return null
  const parent = entry.ancestors[entry.ancestors.length - 1]
  return parent?.type === 'entity' && mapWidth > 0 ? areaView(entry.node, parent, mapWidth) : null
}

/** Whether a collision target is an Area (drawn light blue, tiles with a dot) rather than a StaticBody. */
export const isAreaTarget = (index: SceneIndex, id: string | null | undefined): boolean => !!id && index.byId.get(id)?.node.type === 'area'

/** Whether a collision target is an entity's StaticBody (one shape, no painted tiles). */
export const isBodyTarget = (index: SceneIndex, id: string | null | undefined): boolean => !!id && index.byId.get(id)?.node.type === 'body'

/**
 * The tree with the collision layer or Area `id` edited through its collision-layer view (`edit` returns the view it
 * was given for no change). The same array comes back when nothing changed.
 */
export function editCollisionTarget(nodes: SceneNode[], id: string, mapWidth: number, edit: (layer: CollisionLayerNode) => CollisionLayerNode): SceneNode[] {
  const at = locate(nodes, id)
  if (!at) return nodes
  if (at.node.type === 'collision') return updateNode(nodes, id, (n) => (n.type === 'collision' ? edit(n) : n))
  const anchor = areaAnchorIn(nodes, id)
  if (!anchor || !isShapeHost(at.node)) return nodes
  return updateNode(nodes, id, (n) => {
    if (!isShapeHost(n)) return n
    const view = areaView(n, anchor, mapWidth)
    const edited = edit(view)
    return edited === view ? n : areaFromView(edited, n, anchor, mapWidth)
  })
}

/** One shown Area of the map, as the canvas draws it (light blue, always: the entity draws no box of its own for it). */
export interface ShownArea {
  id: string
  entityId: string
  /** The anchor of its entity (a drag of the entity moves the Area with it). */
  anchor: Anchor
  view: CollisionLayerNode
}

const shownAreasCache = new WeakMap<SceneIndex, { mapWidth: number; list: ShownArea[] }>()

/** Every Area of an entity that is shown (it and every node above it), with its view. Cached per index. */
export function shownAreas(index: SceneIndex, mapWidth: number, isShown: (index: SceneIndex, id: string) => boolean): ShownArea[] {
  const hit = shownAreasCache.get(index)
  if (hit && hit.mapWidth === mapWidth) return hit.list
  const list: ShownArea[] = []
  if (mapWidth > 0) {
    for (const entry of index.byId.values()) {
      const node = entry.node
      if (node.type !== 'area') continue
      const parent = entry.ancestors[entry.ancestors.length - 1]
      if (parent?.type !== 'entity' || !isShown(index, node.id)) continue
      list.push({ id: node.id, entityId: parent.id, anchor: { x: parent.x, y: parent.y }, view: areaView(node, parent, mapWidth) })
    }
  }
  shownAreasCache.set(index, { mapWidth, list })
  return list
}
