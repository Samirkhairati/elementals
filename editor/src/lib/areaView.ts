// An entity's Area as the collision tools see it: a collision layer in map pixels. An Area stores its painted tiles as
// offsets from the tile of its entity's anchor ("dc,dr") and its shapes relative to the anchor, so the Collision panel,
// the shape editor (Move, Edit points, Pen) and the paint tools get a view with map-indexed cells and absolute points,
// and what they make of it is written back (`areaFromView`). Tiles that fall off the map stay in the Area untouched.

import { anchorTileOf } from '../../../shared/engine/triggerAreas'
import type { AreaCells, AreaNode, CollisionLayerNode, CollisionShapeNode, NodeCells, SceneNode, ShapeBox } from '../../../shared/sceneTree'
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

const shift = (points: readonly ShapePoint[], dx: number, dy: number): ShapePoint[] => points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }))
const samePoints = (a: readonly ShapePoint[], b: readonly ShapePoint[]) => a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y)

const views = new WeakMap<AreaNode, { key: string; view: CollisionLayerNode }>()

/** The Area of an entity anchored at `anchor` as a collision layer of a map `mapWidth` tiles across (cached per node). */
export function areaView(area: AreaNode, anchor: Anchor, mapWidth: number): CollisionLayerNode {
  const key = `${anchor.x},${anchor.y},${mapWidth}`
  const hit = views.get(area)
  if (hit && hit.key === key) return hit.view
  const at = anchorTileOf(anchor.x, anchor.y)
  const data: NodeCells = {}
  for (const [k, cell] of Object.entries(area.cells ?? {})) {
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
  const { cells: _cells, ...base } = area
  const view: CollisionLayerNode = { ...base, type: 'collision', data, children }
  views.set(area, { key, view })
  return view
}

/**
 * The Area after its view was edited: cells back to anchor offsets (the Area's tiles off the map kept), shapes back to
 * anchor-relative points. A box shape the edit left alone stays a box; one whose corners moved becomes its points.
 */
export function areaFromView(view: CollisionLayerNode, area: AreaNode, anchor: Anchor, mapWidth: number): AreaNode {
  if (mapWidth <= 0) return area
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
  const before = new Map(area.children.map((c) => [c.id, c]))
  const children = view.children.map((c): SceneNode => {
    if (c.type !== 'collisionShape') return c
    const old = before.get(c.id) as CollisionShapeNode | undefined
    const points = shift(c.points, -anchor.x, -anchor.y)
    if (old?.type === 'collisionShape') {
      const was = old.box ? boxPoints(old.box) : old.points
      if (samePoints(was, points) && (old.box ? c.closed : c.closed === old.closed) && c.name === old.name && c.visible === old.visible && c.locked === old.locked) return old
    }
    const { box: _box, ...rest } = c
    return { ...rest, points }
  })
  const { data: _data, type: _type, ...rest } = view
  const next: AreaNode = { ...area, ...rest, type: 'area', children }
  if (Object.keys(cells).length > 0) next.cells = cells
  else delete next.cells
  return next
}

/** The entity anchor an Area node belongs to (its parent), from the raw tree. */
export function areaAnchorIn(nodes: readonly SceneNode[], id: string): Anchor | null {
  const at = locate(nodes, id)
  if (at?.node.type !== 'area') return null
  const parent = at.parent
  return parent && parent.type === 'entity' ? { x: parent.x, y: parent.y } : null
}

/** The collision layer the collision tools work on for the active layer id: a StaticBody itself, or an Area's view. */
export function collisionTargetOf(index: SceneIndex, id: string | null | undefined, mapWidth: number): CollisionLayerNode | null {
  const entry = id ? index.byId.get(id) : undefined
  if (!entry) return null
  if (entry.node.type === 'collision') return entry.node
  if (entry.node.type !== 'area') return null
  const parent = entry.ancestors[entry.ancestors.length - 1]
  return parent?.type === 'entity' && mapWidth > 0 ? areaView(entry.node, parent, mapWidth) : null
}

/** Whether a collision target is an Area (drawn light blue, tiles with a dot) rather than a StaticBody. */
export const isAreaTarget = (index: SceneIndex, id: string | null | undefined): boolean => !!id && index.byId.get(id)?.node.type === 'area'

/**
 * The tree with the collision layer or Area `id` edited through its collision-layer view (`edit` returns the view it
 * was given for no change). The same array comes back when nothing changed.
 */
export function editCollisionTarget(nodes: SceneNode[], id: string, mapWidth: number, edit: (layer: CollisionLayerNode) => CollisionLayerNode): SceneNode[] {
  const at = locate(nodes, id)
  if (!at) return nodes
  if (at.node.type === 'collision') return updateNode(nodes, id, (n) => (n.type === 'collision' ? edit(n) : n))
  const anchor = areaAnchorIn(nodes, id)
  if (!anchor || at.node.type !== 'area') return nodes
  return updateNode(nodes, id, (n) => {
    if (n.type !== 'area') return n
    const view = areaView(n, anchor, mapWidth)
    const edited = edit(view)
    return edited === view ? n : areaFromView(edited, n, anchor, mapWidth)
  })
}

/** One shown Area of the map, as the canvas draws it. */
export interface ShownArea {
  id: string
  entityId: string
  view: CollisionLayerNode
  /** One shape and no tiles on an entity without a StaticBody: the entity's own area box already shows it. */
  simple: boolean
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
      const shapes = node.children.filter((c) => c.type === 'collisionShape').length
      const body = parent.children.some((c) => c.type === 'body' && c.children.some((k) => k.type === 'collisionShape'))
      const areaCount = parent.children.filter((c) => c.type === 'area').length
      list.push({ id: node.id, entityId: parent.id, view: areaView(node, parent, mapWidth), simple: !body && areaCount === 1 && shapes <= 1 && Object.keys(node.cells ?? {}).length === 0 })
    }
  }
  shownAreasCache.set(index, { mapWidth, list })
  return list
}
