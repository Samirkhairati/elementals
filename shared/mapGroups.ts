// Map groups and connections (docs/map-connections-plan.md). A map group is a named layout: its maps sit at whole-tile
// positions in one shared space, and two maps of a group are connected along every stretch of edge they share. A map
// is in at most one group: the group and the position are the map's own (`level.group` of its scene file), the groups'
// names are `project/map-groups.json`; the sync writes the game's `data/map-groups.json` (maps by game id). Pure.

import { isRecord } from './engine/util.ts'

/** Where a map sits: its group and the tile (column, row) of its top-left corner in the group's space. */
export interface MapGroupRef {
  id: string
  x: number
  y: number
}

/** A group as `project/map-groups.json` lists it. */
export interface MapGroupDef {
  id: string
  name: string
}

/** `project/map-groups.json`. */
export interface MapGroupsFile {
  version: 1
  groups: MapGroupDef[]
}

/** A map placed in a group, in tiles. `map` is its id (a scene id in the editor, a game id in the game). */
export interface PlacedMap {
  map: string
  group: string
  x: number
  y: number
  width: number
  height: number
}

/** `game/public/data/map-groups.json`: each group with its maps by game id. */
export interface GameMapGroups {
  version: 1
  groups: { id: string; name: string; maps: { id: string; x: number; y: number; width: number; height: number }[] }[]
}

export type MapSide = 'left' | 'right' | 'up' | 'down'

/**
 * One stretch where map `from` meets map `to`: the side of `from` it is on, the stretch along that edge in `from`'s tiles
 * (columns for up / down, rows for left / right; `end` exclusive), and where `to`'s first tile is in `from`'s tiles.
 */
export interface MapConnection {
  from: string
  to: string
  side: MapSide
  start: number
  end: number
  dx: number
  dy: number
}

const ID = /^[a-z0-9][a-z0-9_-]*$/
/** Positions stay within this many tiles of the group's origin. */
const MAX_POS = 100_000

export const isMapGroupId = (v: unknown): v is string => typeof v === 'string' && v.length <= 64 && ID.test(v)

/** A map's group read from disk, or undefined (no group, or not usable). */
export function cleanGroupRef(raw: unknown): MapGroupRef | undefined {
  if (!isRecord(raw) || !isMapGroupId(raw.id)) return undefined
  const pos = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && Math.abs(v) <= MAX_POS ? v : 0)
  return { id: raw.id, x: pos(raw.x), y: pos(raw.y) }
}

/** `project/map-groups.json` cleaned: usable ids, one entry per id, a name for each. */
export function normalizeMapGroups(raw: unknown): MapGroupsFile {
  const groups: MapGroupDef[] = []
  const seen = new Set<string>()
  for (const g of isRecord(raw) && Array.isArray(raw.groups) ? raw.groups : []) {
    if (!isRecord(g) || !isMapGroupId(g.id) || seen.has(g.id)) continue
    seen.add(g.id)
    groups.push({ id: g.id, name: typeof g.name === 'string' && g.name.trim() ? g.name.trim() : g.id })
  }
  return { version: 1, groups }
}

/** A free group id made from a name ("Ice Cave" -> `ice-cave`, then `ice-cave-2`...). */
export function newMapGroupId(name: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'group'
  if (!used.has(base)) return base
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`
}

/** The maps of one group. */
export const mapsOfGroup = (maps: readonly PlacedMap[], group: string): PlacedMap[] => maps.filter((m) => m.group === group)

/** Every stretch where `id` meets another map of its group (a corner touch is none). */
export function connectionsOf(maps: readonly PlacedMap[], id: string): MapConnection[] {
  const a = maps.find((m) => m.map === id)
  if (!a) return []
  const out: MapConnection[] = []
  for (const b of maps) {
    if (b === a || b.group !== a.group) continue
    const dx = b.x - a.x
    const dy = b.y - a.y
    // along a vertical edge: the rows both cover
    const rows = [Math.max(a.y, b.y) - a.y, Math.min(a.y + a.height, b.y + b.height) - a.y] as const
    const cols = [Math.max(a.x, b.x) - a.x, Math.min(a.x + a.width, b.x + b.width) - a.x] as const
    if (rows[1] > rows[0]) {
      if (b.x === a.x + a.width) out.push({ from: a.map, to: b.map, side: 'right', start: rows[0], end: rows[1], dx, dy })
      else if (b.x + b.width === a.x) out.push({ from: a.map, to: b.map, side: 'left', start: rows[0], end: rows[1], dx, dy })
    }
    if (cols[1] > cols[0]) {
      if (b.y === a.y + a.height) out.push({ from: a.map, to: b.map, side: 'down', start: cols[0], end: cols[1], dx, dy })
      else if (b.y + b.height === a.y) out.push({ from: a.map, to: b.map, side: 'up', start: cols[0], end: cols[1], dx, dy })
    }
  }
  return out
}

/** Pairs of maps of the same group that overlap (an error: a tile would belong to both). */
export function overlappingMaps(maps: readonly PlacedMap[]): [string, string][] {
  const out: [string, string][] = []
  for (let i = 0; i < maps.length; i++) {
    for (let j = i + 1; j < maps.length; j++) {
      const a = maps[i]
      const b = maps[j]
      if (a.group !== b.group) continue
      if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) out.push([a.map, b.map])
    }
  }
  return out
}

/** The connection that a tile just past `from`'s edge (map tiles of `from`, may be outside it) leads into, or null. */
export function connectionAt(connections: readonly MapConnection[], col: number, row: number, width: number, height: number): MapConnection | null {
  for (const c of connections) {
    const along = c.side === 'left' || c.side === 'right' ? row : col
    if (along < c.start || along >= c.end) continue
    if (c.side === 'right' && col === width) return c
    if (c.side === 'left' && col === -1) return c
    if (c.side === 'down' && row === height) return c
    if (c.side === 'up' && row === -1) return c
  }
  return null
}

/** The maps that can be walked to from `id` through connections, `id`'s own included (one seamless stretch of a group). */
export function reachableMaps(maps: readonly PlacedMap[], id: string): PlacedMap[] {
  const start = maps.find((m) => m.map === id)
  if (!start) return []
  const found = new Map<string, PlacedMap>([[start.map, start]])
  const queue = [start]
  while (queue.length > 0) {
    const at = queue.shift()!
    for (const c of connectionsOf(maps, at.map)) {
      if (found.has(c.to)) continue
      const next = maps.find((m) => m.map === c.to)
      if (!next) continue
      found.set(next.map, next)
      queue.push(next)
    }
  }
  return [...found.values()]
}

/**
 * The box (pixels, `from`'s space) the camera may show: every map `from` connects to, near or far (`reachableMaps`).
 * The same box seen from any of them, so the view never jumps when the player crosses from one into the next.
 */
export function connectedViewBox(reachable: readonly PlacedMap[], from: PlacedMap, tile: number): { x: number; y: number; width: number; height: number } {
  let x0 = 0
  let y0 = 0
  let x1 = from.width * tile
  let y1 = from.height * tile
  for (const m of reachable) {
    x0 = Math.min(x0, (m.x - from.x) * tile)
    y0 = Math.min(y0, (m.y - from.y) * tile)
    x1 = Math.max(x1, (m.x - from.x + m.width) * tile)
    y1 = Math.max(y1, (m.y - from.y + m.height) * tile)
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

/** The maps of `maps` other than `from` whose box touches `from`'s grown by `margin` tiles (what can be on screen with it). */
export function mapsNear(maps: readonly PlacedMap[], from: PlacedMap, margin: { x: number; y: number }): PlacedMap[] {
  return maps.filter(
    (m) =>
      m.map !== from.map &&
      m.x <= from.x + from.width + margin.x &&
      m.x + m.width >= from.x - margin.x &&
      m.y <= from.y + from.height + margin.y &&
      m.y + m.height >= from.y - margin.y,
  )
}

/** The game's group file read defensively: the placed maps (by game id) and the group names. */
export function readGameMapGroups(raw: unknown): { maps: PlacedMap[]; names: Map<string, string> } {
  const maps: PlacedMap[] = []
  const names = new Map<string, string>()
  const seen = new Set<string>()
  for (const g of isRecord(raw) && Array.isArray(raw.groups) ? raw.groups : []) {
    if (!isRecord(g) || !isMapGroupId(g.id)) continue
    names.set(g.id, typeof g.name === 'string' ? g.name : g.id)
    for (const m of Array.isArray(g.maps) ? g.maps : []) {
      if (!isRecord(m) || typeof m.id !== 'string' || seen.has(m.id)) continue
      const n = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : NaN)
      const box = { x: n(m.x), y: n(m.y), width: n(m.width), height: n(m.height) }
      if (Object.values(box).some(Number.isNaN) || box.width <= 0 || box.height <= 0) continue
      seen.add(m.id)
      maps.push({ map: m.id, group: g.id, ...box })
    }
  }
  return { maps, names }
}

/** The game's group file from the placed maps (game ids) and the groups' names; groups with no maps are left out. */
export function gameMapGroups(maps: readonly PlacedMap[], groups: readonly MapGroupDef[]): GameMapGroups {
  const ids = [...new Set(maps.map((m) => m.group))].sort()
  return {
    version: 1,
    groups: ids.map((id) => ({
      id,
      name: groups.find((g) => g.id === id)?.name ?? id,
      maps: mapsOfGroup(maps, id)
        .map(({ map, x, y, width, height }) => ({ id: map, x, y, width, height }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    })),
  }
}
