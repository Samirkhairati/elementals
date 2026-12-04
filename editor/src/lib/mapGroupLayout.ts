// The Map Groups view's model (docs/maps.md "Map groups and connections"): the project's levels as boxes, the groups they
// are in, where a new one goes, the magnet that makes a dragged map touch its neighbours, and the bars drawn where two maps
// of a group connect. Pure; the view (components/editor/mapGroups) and the Level card use it.

import { connectionsOf, overlappingMaps, type MapGroupDef, type MapGroupRef, type PlacedMap } from '../../../shared/mapGroups'
import type { SceneEntry, SceneFile } from '../../../shared/scenes'

/** A level (a scene file with `level`) as the view shows it: its scene id, name, size in tiles and group. */
export interface LevelBox {
  id: string
  name: string
  width: number
  height: number
  group?: MapGroupRef
}

/** A group as the view lists it: from project/map-groups.json (`known`), or only named by a level (`known: false`). */
export interface GroupView {
  id: string
  name: string
  known: boolean
  maps: LevelBox[]
}

/** The project's levels, by scene id. */
export function levelsOf(entries: readonly SceneEntry[]): LevelBox[] {
  return entries
    .filter((e) => e.source === 'file' && e.file.level)
    .map((e) => {
      const level = e.file.level!
      return { id: e.id, name: e.name, width: Math.max(1, level.width), height: Math.max(1, level.height), ...(level.group ? { group: level.group } : {}) }
    })
    .sort((a, b) => a.id.localeCompare(b.id))
}

/** The levels that are in a group, placed (`map` = the scene id). */
export function placedOf(levels: readonly LevelBox[]): PlacedMap[] {
  return levels.flatMap((l) => (l.group ? [{ map: l.id, group: l.group.id, x: l.group.x, y: l.group.y, width: l.width, height: l.height }] : []))
}

/** The groups in the file's order, then the ones only a level names; each with its levels. */
export function groupsView(defs: readonly MapGroupDef[], levels: readonly LevelBox[]): GroupView[] {
  const out: GroupView[] = defs.map((g) => ({ id: g.id, name: g.name, known: true, maps: [] }))
  for (const l of levels) {
    if (!l.group) continue
    let g = out.find((x) => x.id === l.group!.id)
    if (!g) {
      g = { id: l.group.id, name: l.group.id, known: false, maps: [] }
      out.push(g)
    }
    g.maps.push(l)
  }
  return out
}

/** The scene file with the level's group set (or taken away). */
export function withLevelGroup(file: SceneFile, group: MapGroupRef | undefined): SceneFile {
  if (!file.level) return file
  const { group: _old, ...level } = file.level
  return { ...file, level: group ? { ...level, group: { id: group.id, x: group.x, y: group.y } } : level }
}

/** Where a map of `width` x `height` tiles joins a group: right of what is there, at the top; (0, 0) in an empty group. */
export function freeSpot(placed: readonly PlacedMap[], group: string): { x: number; y: number } {
  const maps = placed.filter((m) => m.group === group)
  if (maps.length === 0) return { x: 0, y: 0 }
  return { x: Math.max(...maps.map((m) => m.x + m.width)), y: Math.min(...maps.map((m) => m.y)) }
}

/**
 * The magnet of a drag: the map moved to (x, y), then nudged by up to `reach` tiles so that one of its edges lies on an
 * edge of another map of the group (and the maps overlap along it), the nearest such fit on each axis.
 */
export function snapMove(moving: PlacedMap, x: number, y: number, others: readonly PlacedMap[], reach = 1): { x: number; y: number } {
  let bestX: number | null = null
  let bestY: number | null = null
  for (const o of others) {
    if (o.map === moving.map || o.group !== moving.group) continue
    const alongY = y < o.y + o.height + reach && y + moving.height > o.y - reach
    const alongX = x < o.x + o.width + reach && x + moving.width > o.x - reach
    if (alongY) {
      for (const tx of [o.x + o.width, o.x - moving.width]) {
        if (Math.abs(tx - x) <= reach && (bestX === null || Math.abs(tx - x) < Math.abs(bestX - x))) bestX = tx
      }
    }
    if (alongX) {
      for (const ty of [o.y + o.height, o.y - moving.height]) {
        if (Math.abs(ty - y) <= reach && (bestY === null || Math.abs(ty - y) < Math.abs(bestY - y))) bestY = ty
      }
    }
  }
  return { x: bestX ?? x, y: bestY ?? y }
}

/** A stretch where two maps of the group connect, in group tiles: a vertical bar at `x` from `y` (`length` long), or a horizontal one. */
export interface ConnectionBar {
  a: string
  b: string
  vertical: boolean
  x: number
  y: number
  length: number
}

/** Every connected stretch of a group, once each. */
export function connectionBars(placed: readonly PlacedMap[], group: string): ConnectionBar[] {
  const maps = placed.filter((m) => m.group === group)
  const out: ConnectionBar[] = []
  for (const a of maps) {
    for (const c of connectionsOf(maps, a.map)) {
      if (c.side === 'right') out.push({ a: a.map, b: c.to, vertical: true, x: a.x + a.width, y: a.y + c.start, length: c.end - c.start })
      else if (c.side === 'down') out.push({ a: a.map, b: c.to, vertical: false, x: a.x + c.start, y: a.y + a.height, length: c.end - c.start })
    }
  }
  return out
}

/** The ids of the maps of a group that overlap another one (drawn red). */
export function overlappingIds(placed: readonly PlacedMap[], group: string): Set<string> {
  return new Set(overlappingMaps(placed.filter((m) => m.group === group)).flat())
}

/** The box (tiles) around a group's maps, or null when it has none. */
export function groupBounds(placed: readonly PlacedMap[], group: string): { x: number; y: number; width: number; height: number } | null {
  const maps = placed.filter((m) => m.group === group)
  if (maps.length === 0) return null
  const x0 = Math.min(...maps.map((m) => m.x))
  const y0 = Math.min(...maps.map((m) => m.y))
  const x1 = Math.max(...maps.map((m) => m.x + m.width))
  const y1 = Math.max(...maps.map((m) => m.y + m.height))
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

/** The ids of a group's maps that touch or lie inside a box (tiles), for a box selection. */
export function mapsInRect(placed: readonly PlacedMap[], group: string, r: { x: number; y: number; width: number; height: number }): string[] {
  return placed
    .filter((m) => m.group === group && m.x < r.x + r.width && m.x + m.width > r.x && m.y < r.y + r.height && m.y + m.height > r.y)
    .map((m) => m.map)
}

/** The placed maps with the ones in `ids` moved by (dx, dy) tiles. */
export function movedBy(placed: readonly PlacedMap[], ids: ReadonlySet<string>, dx: number, dy: number): PlacedMap[] {
  if (dx === 0 && dy === 0) return placed as PlacedMap[]
  return placed.map((m) => (ids.has(m.map) ? { ...m, x: m.x + dx, y: m.y + dy } : m))
}

/**
 * The magnet of a drag of several maps: their box moved by (dx, dy), snapped onto the edges of the group's other maps
 * (snapMove), as the delta to apply to each of them. One map's box is the map itself.
 */
export function snapSelection(placed: readonly PlacedMap[], ids: ReadonlySet<string>, dx: number, dy: number, reach = 1): { dx: number; dy: number } {
  const moving = placed.filter((m) => ids.has(m.map))
  if (moving.length === 0) return { dx, dy }
  const group = moving[0].group
  const box = groupBounds(moving, group)!
  const others = placed.filter((m) => !ids.has(m.map))
  const at = snapMove({ map: '\0selection', group, ...box }, box.x + dx, box.y + dy, others, reach)
  return { dx: at.x - box.x, dy: at.y - box.y }
}

/** The maps of a group (of two or more) that connect to no other one: the player can never walk into them. */
export function isolatedIds(placed: readonly PlacedMap[], group: string): Set<string> {
  const maps = placed.filter((m) => m.group === group)
  if (maps.length < 2) return new Set()
  return new Set(maps.filter((m) => connectionsOf(maps, m.map).length === 0).map((m) => m.map))
}

/** How many separate parts a group falls into (maps joined by connections); 1 = one can walk everywhere. */
export function groupParts(placed: readonly PlacedMap[], group: string): number {
  const maps = placed.filter((m) => m.group === group)
  const seen = new Set<string>()
  let parts = 0
  for (const start of maps) {
    if (seen.has(start.map)) continue
    parts++
    const todo = [start.map]
    seen.add(start.map)
    while (todo.length) {
      for (const c of connectionsOf(maps, todo.pop()!)) {
        if (!seen.has(c.to)) {
          seen.add(c.to)
          todo.push(c.to)
        }
      }
    }
  }
  return parts
}
