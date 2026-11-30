// Collision layers: one layer type for everything that blocks movement. A collision layer holds a list of items, each
// either a set of painted tiles (a "tiles" item) or one shape (a closed polygon or an open line, shared/collisionShapes.ts).
// A map can have several collision layers; the game blocks with all of them.
//
// Storage (kept so painting, undo, resizing and the exporter work on it unchanged):
//  * the painted cells are the layer's `data`, each a `__collision__` marker tile; `tile.group` says which tiles item it
//    belongs to (a cell with no group, or an unknown one, belongs to the first tiles item);
//  * the tiles items are `tileGroups` (id + name), in list order;
//  * the shapes are `shapes`, each one item.
// Maps written before collision layers held shapes had a separate `polygons` layer type: `migrateCollisionLayers` turns
// those into collision layers when a map is loaded or exported. Pure, no DOM or Node imports.

import type { CollisionShape } from './collisionShapes.ts'
import { cellKey, cellPos } from './cellKeys.ts'

export const COLLISION_MARKER_ID = '__collision__'

/** A named set of the painted tiles of a collision layer. */
export interface CollisionTileGroup {
  id: string
  name: string
}

interface CollisionCell {
  tilesetId: string
  x: number
  y: number
  group?: string
}

/** The fields of a layer this module reads and writes. */
export interface CollisionLayerLike {
  type: string
  data?: Record<number | string, CollisionCell>
  /** Its cells are `"col,row"` offsets from this anchor's tile (shared/cellKeys.ts); absent = map cell indexes. */
  cellAnchor?: { x: number; y: number }
  tileGroups?: CollisionTileGroup[]
  shapes?: CollisionShape[]
}

/** One row of a collision layer's item list. */
export type CollisionItem =
  | { kind: 'tiles'; id: string; name: string; count: number }
  | { kind: 'shape'; id: string; name: string; closed: boolean; count: number }

/** The id of the tiles item a migrated layer's existing cells belong to. */
export const DEFAULT_TILE_GROUP_ID = 'tiles'

/** The tiles item a cell belongs to: its own group when the layer has it, else the first one (null without any). */
export function cellGroupId(layer: Pick<CollisionLayerLike, 'tileGroups'>, cell: Pick<CollisionCell, 'group'>): string | null {
  const groups = layer.tileGroups ?? []
  if (cell.group && groups.some((g) => g.id === cell.group)) return cell.group
  return groups[0]?.id ?? null
}

/** The shown name of a shape: its own, else "Polygon n" / "Line n" by its place among the layer's shapes of that kind. */
export function shapeLabel(shapes: readonly CollisionShape[], shape: CollisionShape): string {
  if (shape.name) return shape.name
  const sameKind = shapes.filter((s) => s.closed === shape.closed)
  return `${shape.closed ? 'Polygon' : 'Line'} ${sameKind.indexOf(shape) + 1}`
}

/** The item list of a collision layer: the tiles items (with how many cells each has), then the shapes. */
export function collisionItems(layer: CollisionLayerLike): CollisionItem[] {
  const counts = new Map<string, number>()
  for (const cell of Object.values(layer.data ?? {})) {
    const id = cellGroupId(layer, cell)
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  const shapes = layer.shapes ?? []
  return [
    ...(layer.tileGroups ?? []).map((g): CollisionItem => ({ kind: 'tiles', id: g.id, name: g.name, count: counts.get(g.id) ?? 0 })),
    ...shapes.map((s): CollisionItem => ({ kind: 'shape', id: s.id, name: shapeLabel(shapes, s), closed: s.closed, count: s.points.length })),
  ]
}

/** The map tiles of one tiles item (a map-cell layer needs the map's `width`). */
export function tileGroupCells(layer: CollisionLayerLike, groupId: string, width: number): { col: number; row: number }[] {
  const out: { col: number; row: number }[] = []
  for (const [key, cell] of Object.entries(layer.data ?? {})) {
    if (cellGroupId(layer, cell) !== groupId) continue
    const at = cellPos(layer, key, width)
    if (at) out.push(at)
  }
  return out
}

/**
 * After painting: the cells that were not in the layer before (`layer.data`) join `groupId`; every other cell keeps the
 * item it had. Returns the same `data` object when nothing changes.
 */
export function assignNewCells<D extends Record<number | string, CollisionCell>>(layer: Pick<CollisionLayerLike, 'data'>, data: D, groupId: string): D {
  const before = layer.data ?? {}
  let out: D | null = null
  for (const [key, cell] of Object.entries(data)) {
    if (before[key] || cell.group === groupId) continue
    out ??= { ...data }
    ;(out as Record<string, CollisionCell>)[key] = { ...cell, group: groupId }
  }
  return out ?? data
}

/** Whether painting added cells to the layer (cells that `layer.data` did not have). */
export function hasNewCells(layer: Pick<CollisionLayerLike, 'data'>, data: Record<number | string, unknown>): boolean {
  const before = layer.data ?? {}
  return Object.keys(data).some((key) => !before[key])
}

/**
 * The cells of one tiles item moved by (dCol, dRow) whole tiles on a map `width` x `height` tiles: the move is shortened
 * so no cell leaves the map, a moved cell takes the place of any cell already there (that cell now belongs to the moved
 * item) and the other items' cells stay. Returns the move that was made and the new `data` (the same object when nothing moves).
 */
export function moveTileGroup<D extends Record<number | string, CollisionCell>>(
  layer: Pick<CollisionLayerLike, 'tileGroups' | 'cellAnchor'> & { data?: D },
  groupId: string,
  dCol: number,
  dRow: number,
  width: number,
  height: number
): { data: D; dCol: number; dRow: number } {
  const data = (layer.data ?? {}) as D
  const own = Object.entries(data)
    .filter(([, cell]) => cellGroupId(layer, cell) === groupId)
    .flatMap(([key, cell]) => {
      const at = cellPos(layer, key, width)
      return at ? [{ ...at, cell }] : []
    })
  if (own.length === 0 || width <= 0 || height <= 0) return { data, dCol: 0, dRow: 0 }
  const cols = own.map((c) => c.col)
  const rows = own.map((c) => c.row)
  const dc = Math.max(-Math.min(...cols), Math.min(width - 1 - Math.max(...cols), Math.round(dCol)))
  const dr = Math.max(-Math.min(...rows), Math.min(height - 1 - Math.max(...rows), Math.round(dRow)))
  // (`|| 0`: no -0 when the item sits on the edge it is pushed against)
  if (dc === 0 && dr === 0) return { data, dCol: 0, dRow: 0 }
  const out: Record<string, CollisionCell> = {}
  for (const [key, cell] of Object.entries(data)) if (cellGroupId(layer, cell) !== groupId) out[key] = cell
  for (const { col, row, cell } of own) {
    const key = cellKey(layer, col + dc, row + dr, width)
    if (key !== null) out[key] = { ...cell, group: groupId }
  }
  return { data: out as D, dCol: dc || 0, dRow: dr || 0 }
}

/**
 * Every cell moved by whole tiles (`dCol`, `dRow`) on a map `width` x `height` tiles; cells pushed off the map are
 * dropped. The same object comes back for no move.
 */
export function shiftCells<D extends Record<number | string, unknown>>(data: D, dCol: number, dRow: number, width: number, height: number): D {
  const dc = Math.round(dCol) || 0
  const dr = Math.round(dRow) || 0
  if ((dc === 0 && dr === 0) || width <= 0 || height <= 0) return data
  const out: Record<string, unknown> = {}
  for (const [key, cell] of Object.entries(data)) {
    const k = Number(key)
    const col = (k % width) + dc
    const row = Math.floor(k / width) + dr
    if (col < 0 || row < 0 || col >= width || row >= height) continue
    out[row * width + col] = cell
  }
  return out as D
}

/** The box (map pixels) around every shape and painted cell of a layer, or null when it has none. */
export function collisionBounds(layer: Pick<CollisionLayerLike, 'data' | 'shapes' | 'cellAnchor'>, width: number): { left: number; top: number; right: number; bottom: number } | null {
  const xs: number[] = []
  const ys: number[] = []
  for (const s of layer.shapes ?? []) for (const p of s.points) {
    xs.push(p.x)
    ys.push(p.y)
  }
  for (const key of Object.keys(layer.data ?? {})) {
    const at = cellPos(layer, key, width)
    if (!at) continue
    const { col, row } = at
    xs.push(col * 32, col * 32 + 32)
    ys.push(row * 32, row * 32 + 32)
  }
  if (xs.length === 0) return null
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }
}

/** The layer without one item: a tiles item takes its cells with it; a shape is removed. */
export function removeCollisionItem<L extends CollisionLayerLike>(layer: L, itemId: string): L {
  if (layer.tileGroups?.some((g) => g.id === itemId)) {
    const data: Record<string, CollisionCell> = {}
    for (const [key, cell] of Object.entries(layer.data ?? {})) if (cellGroupId(layer, cell) !== itemId) data[key] = cell
    return { ...layer, tileGroups: layer.tileGroups.filter((g) => g.id !== itemId), data }
  }
  if (layer.shapes?.some((s) => s.id === itemId)) return { ...layer, shapes: layer.shapes.filter((s) => s.id !== itemId) }
  return layer
}

/** The layer with one item renamed (a blank name is ignored). */
export function renameCollisionItem<L extends CollisionLayerLike>(layer: L, itemId: string, name: string): L {
  const trimmed = name.trim()
  if (!trimmed) return layer
  if (layer.tileGroups?.some((g) => g.id === itemId)) {
    return { ...layer, tileGroups: layer.tileGroups.map((g) => (g.id === itemId ? { ...g, name: trimmed } : g)) }
  }
  if (layer.shapes?.some((s) => s.id === itemId)) return { ...layer, shapes: layer.shapes.map((s) => (s.id === itemId ? { ...s, name: trimmed } : s)) }
  return layer
}

/** A name for a new tiles item: "Tiles", "Tiles 2", ... (the first free one). */
export function nextTileGroupName(layer: Pick<CollisionLayerLike, 'tileGroups'>): string {
  const names = new Set((layer.tileGroups ?? []).map((g) => g.name))
  if (!names.has('Tiles')) return 'Tiles'
  let n = 2
  while (names.has(`Tiles ${n}`)) n++
  return `Tiles ${n}`
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Old layers as today's collision layers: a `polygons` layer (shapes only) becomes a `collision` layer, and a collision
 * layer with painted cells but no tiles items gets one ("Tiles") that holds them. Pure and idempotent; returns the same
 * array when nothing changes.
 */
export function migrateCollisionLayers<T>(layers: readonly T[]): { value: T[]; changed: boolean } {
  let changed = false
  const value = layers.map((layer) => {
    if (!isObject(layer)) return layer
    let next = layer
    if (next.type === 'polygons') next = { ...next, type: 'collision', shapes: Array.isArray(next.shapes) ? next.shapes : [] }
    if (next.type === 'collision') {
      const hasCells = isObject(next.data) && Object.keys(next.data).length > 0
      const groups = Array.isArray(next.tileGroups) ? next.tileGroups : []
      if (hasCells && groups.length === 0) next = { ...next, tileGroups: [{ id: DEFAULT_TILE_GROUP_ID, name: 'Tiles' }] }
    }
    if (next !== layer) changed = true
    return next as T
  })
  return { value: changed ? value : (layers as T[]), changed }
}
