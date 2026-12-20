// Autotiles (docs/autotiles.md): a tileset's metadata names which of its tiles belong to a ground ("Grass", "Path",
// "Water") and how each one joins its neighbours, so a brush can paint the ground and pick every tile from the cells around.
// The sets live in the tileset's `<name>.json` under `autotiles`; a tile is its column and row in the picture. The brush
// writes plain tiles, so the export and the game never see any of this. Pure; type-strippable (no enums).

import { isRecord } from './engine/util.ts'

/**
 * How tiles of a set join: `blob` matches corners and sides (8 neighbours plus a centre terrain, the 47-tile set), `sides`
 * the 4 sides plus a centre (16 tiles: paths, rivers, fences), `corners` the 4 corners only (Wang corners / the dual grid: 16
 * tiles for a pair of terrains, transitions drawn across the tile).
 */
export type AutotileMode = 'blob' | 'sides' | 'corners'
export const AUTOTILE_MODES: readonly AutotileMode[] = ['blob', 'sides', 'corners']
/** Godot's names of the modes (a terrain set's mode). */
export const AUTOTILE_MODE_LABELS: Record<AutotileMode, string> = { blob: 'Match corners and sides', sides: 'Match sides', corners: 'Match corners' }

export type AutotileBit = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'
export const SIDE_BITS: readonly AutotileBit[] = ['n', 'e', 's', 'w']
export const CORNER_BITS: readonly AutotileBit[] = ['nw', 'ne', 'se', 'sw']
export const ALL_BITS: readonly AutotileBit[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']
/** A labelled part of a tile: a side, a corner, or its centre. */
export type AutotilePart = AutotileBit | 'center'

/** The cell a bit looks at, from the tile's own cell. */
export const BIT_OFFSET: Record<AutotileBit, { dx: number; dy: number }> = {
  n: { dx: 0, dy: -1 },
  ne: { dx: 1, dy: -1 },
  e: { dx: 1, dy: 0 },
  se: { dx: 1, dy: 1 },
  s: { dx: 0, dy: 1 },
  sw: { dx: -1, dy: 1 },
  w: { dx: -1, dy: 0 },
  nw: { dx: -1, dy: -1 },
}
export const OPPOSITE_BIT: Record<AutotileBit, AutotileBit> = { n: 's', ne: 'sw', e: 'w', se: 'nw', s: 'n', sw: 'ne', w: 'e', nw: 'se' }
/** The two sides next to a corner. */
const CORNER_SIDES: Record<string, [AutotileBit, AutotileBit]> = { ne: ['n', 'e'], se: ['s', 'e'], sw: ['s', 'w'], nw: ['n', 'w'] }

export const bitsOfMode = (mode: AutotileMode): readonly AutotileBit[] => (mode === 'blob' ? ALL_BITS : mode === 'sides' ? SIDE_BITS : CORNER_BITS)
/** Whether the tiles of a mode have a centre terrain (every mode but `corners`). */
export const usesCenter = (mode: AutotileMode): boolean => mode !== 'corners'
/** The parts of a tile a mode labels: its bits, and the centre where it has one. */
export const partsOfMode = (mode: AutotileMode): readonly AutotilePart[] => (usesCenter(mode) ? [...bitsOfMode(mode), 'center'] : bitsOfMode(mode))
const isSide = (bit: AutotileBit): boolean => bit.length === 1

export interface AutotileTerrain {
  id: string
  name: string
  /** `#rrggbb`: the terrain's colour in the editor's overlays. */
  color: string
}

export interface AutotileTile {
  x: number
  y: number
  /** The tile's own terrain (`blob` / `sides`). */
  center?: string
  /** The terrain on each side / corner; a missing bit is nothing (an empty cell or a tile of another set). */
  bits: Partial<Record<AutotileBit, string>>
  /** How often it is chosen among the tiles that fit equally well; absent = 1, 0 = only when nothing else fits. */
  weight?: number
}

export interface AutotileSet {
  id: string
  name: string
  mode: AutotileMode
  terrains: AutotileTerrain[]
  tiles: AutotileTile[]
}

/** A painted cell's tile: its tileset and its column / row in the picture (EditorTile without the collision group). */
export interface AutotileTileRef {
  tilesetId: string
  x: number
  y: number
}

export interface Cell {
  x: number
  y: number
}

// ── reading and cleaning ─────────────────────────────────────────────────────────────────────────

/** Colours new terrains get in turn. */
export const TERRAIN_COLORS = ['#4caf50', '#c8a165', '#3b82f6', '#a855f7', '#ef4444', '#f59e0b', '#14b8a6', '#ec4899']

const HEX = /^#[0-9a-f]{6}$/i
const cleanName = (v: unknown, fallback: string): string => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, 40) : fallback)
const isBit = (v: string): v is AutotileBit => (ALL_BITS as readonly string[]).includes(v)
const isMode = (v: unknown): v is AutotileMode => typeof v === 'string' && (AUTOTILE_MODES as readonly string[]).includes(v)
const cellIndex = (x: number, y: number): string => `${x},${y}`

/** The tiles of a set as read from data: on the picture's grid, each place once (the first wins), only known terrains. */
function cleanTiles(raw: unknown, terrains: ReadonlySet<string>): AutotileTile[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: AutotileTile[] = []
  for (const t of raw) {
    if (!isRecord(t) || !Number.isInteger(t.x) || !Number.isInteger(t.y) || (t.x as number) < 0 || (t.y as number) < 0) continue
    const x = t.x as number
    const y = t.y as number
    if (seen.has(cellIndex(x, y))) continue
    const bits: Partial<Record<AutotileBit, string>> = {}
    if (isRecord(t.bits)) {
      for (const [bit, id] of Object.entries(t.bits)) if (isBit(bit) && typeof id === 'string' && terrains.has(id)) bits[bit] = id
    }
    const center = typeof t.center === 'string' && terrains.has(t.center) ? t.center : undefined
    if (!center && Object.keys(bits).length === 0) continue
    seen.add(cellIndex(x, y))
    const tile: AutotileTile = { x, y, bits }
    if (center) tile.center = center
    if (typeof t.weight === 'number' && Number.isFinite(t.weight) && t.weight >= 0 && t.weight !== 1) tile.weight = Math.min(1000, t.weight)
    out.push(tile)
  }
  return out
}

/** A tileset's `autotiles` as read from its metadata: valid sets only (ids unique), each terrain id once, tiles cleaned. */
export function cleanAutotileSets(raw: unknown): AutotileSet[] {
  if (!Array.isArray(raw)) return []
  const ids = new Set<string>()
  const out: AutotileSet[] = []
  for (const s of raw) {
    if (!isRecord(s) || typeof s.id !== 'string' || !s.id || ids.has(s.id)) continue
    ids.add(s.id)
    const terrains: AutotileTerrain[] = []
    const terrainIds = new Set<string>()
    for (const t of Array.isArray(s.terrains) ? s.terrains : []) {
      if (!isRecord(t) || typeof t.id !== 'string' || !t.id || terrainIds.has(t.id)) continue
      terrainIds.add(t.id)
      const color = typeof t.color === 'string' && HEX.test(t.color) ? t.color.toLowerCase() : TERRAIN_COLORS[terrains.length % TERRAIN_COLORS.length]
      terrains.push({ id: t.id, name: cleanName(t.name, t.id), color })
    }
    out.push({ id: s.id, name: cleanName(s.name, 'Autotiles'), mode: isMode(s.mode) ? s.mode : 'blob', terrains, tiles: cleanTiles(s.tiles, terrainIds) })
  }
  return out
}

// ── editing (pure: each returns a new set) ───────────────────────────────────────────────────────

/** A name free among `taken` ("Grass", "Grass 2", ...). */
export function freeName(base: string, taken: readonly string[]): string {
  const used = new Set(taken.map((n) => n.toLowerCase()))
  if (!used.has(base.toLowerCase())) return base
  for (let i = 2; ; i++) if (!used.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`
}

/** A short id free among `taken`, made from `name` ("Tall grass" -> "tall-grass", "tall-grass-2"). */
export function freeId(name: string, taken: readonly string[]): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'terrain'
  const used = new Set(taken)
  if (!used.has(base)) return base
  for (let i = 2; ; i++) if (!used.has(`${base}-${i}`)) return `${base}-${i}`
}

export function newAutotileSet(id: string, name: string, mode: AutotileMode): AutotileSet {
  return { id, name, mode, terrains: [], tiles: [] }
}

/** The set with a new terrain at the end (name and colour free among the others). Returns the set and the new id. */
export function addTerrain(set: AutotileSet, name: string): { set: AutotileSet; id: string } {
  const finalName = freeName(name, set.terrains.map((t) => t.name))
  const id = freeId(finalName, set.terrains.map((t) => t.id))
  const color = TERRAIN_COLORS.find((c) => !set.terrains.some((t) => t.color === c)) ?? TERRAIN_COLORS[set.terrains.length % TERRAIN_COLORS.length]
  return { set: { ...set, terrains: [...set.terrains, { id, name: finalName, color }] }, id }
}

export function updateTerrain(set: AutotileSet, id: string, patch: Partial<Pick<AutotileTerrain, 'name' | 'color'>>): AutotileSet {
  return { ...set, terrains: set.terrains.map((t) => (t.id === id ? { ...t, ...patch, name: patch.name !== undefined ? cleanName(patch.name, t.name) : t.name } : t)) }
}

/** The set with the terrain moved to `index` (the first terrain is a `corners` set's background). */
export function moveTerrain(set: AutotileSet, id: string, index: number): AutotileSet {
  const from = set.terrains.findIndex((t) => t.id === id)
  if (from === -1) return set
  const terrains = set.terrains.slice()
  const [t] = terrains.splice(from, 1)
  terrains.splice(Math.max(0, Math.min(terrains.length, index)), 0, t)
  return { ...set, terrains }
}

/** The set without the terrain: its bits go, and so do the tiles centred on it or left with no label. */
export function removeTerrain(set: AutotileSet, id: string): AutotileSet {
  const terrains = set.terrains.filter((t) => t.id !== id)
  return { ...set, terrains, tiles: cleanTiles(set.tiles, new Set(terrains.map((t) => t.id))) }
}

/** The set's tile at a place in the picture. */
export function tileAt(set: AutotileSet, x: number, y: number): AutotileTile | undefined {
  return set.tiles.find((t) => t.x === x && t.y === y)
}

/**
 * The set with one part of the tile at (x, y) labelled `terrain` (null clears it). A tile that gets its first label joins
 * the set; one left with none leaves it.
 */
export function labelTile(set: AutotileSet, x: number, y: number, part: AutotilePart, terrain: string | null): AutotileSet {
  if (terrain !== null && !set.terrains.some((t) => t.id === terrain)) return set
  const old = tileAt(set, x, y)
  const tile: AutotileTile = old ? { ...old, bits: { ...old.bits } } : { x, y, bits: {} }
  if (part === 'center') {
    if (terrain === null) delete tile.center
    else tile.center = terrain
  } else if (terrain === null) delete tile.bits[part]
  else tile.bits[part] = terrain
  return withTile(set, x, y, tile.center || Object.keys(tile.bits).length > 0 ? tile : null)
}

/** The set with the tile at (x, y) replaced (null = taken out), keeping the tiles' order. */
export function withTile(set: AutotileSet, x: number, y: number, tile: AutotileTile | null): AutotileSet {
  const at = set.tiles.findIndex((t) => t.x === x && t.y === y)
  const tiles = set.tiles.slice()
  if (at === -1) {
    if (tile) tiles.push(tile)
  } else if (tile) tiles[at] = tile
  else tiles.splice(at, 1)
  return { ...set, tiles }
}

/** The set without the tiles at these places. */
export function removeTiles(set: AutotileSet, cells: readonly Cell[]): AutotileSet {
  const drop = new Set(cells.map((c) => cellIndex(c.x, c.y)))
  return { ...set, tiles: set.tiles.filter((t) => !drop.has(cellIndex(t.x, t.y))) }
}

/** The set with the weight of the tiles at these places (1 is stored as no weight). */
export function setTileWeight(set: AutotileSet, cells: readonly Cell[], weight: number): AutotileSet {
  const on = new Set(cells.map((c) => cellIndex(c.x, c.y)))
  const w = Number.isFinite(weight) ? Math.max(0, Math.min(1000, weight)) : 1
  return {
    ...set,
    tiles: set.tiles.map((t) => {
      if (!on.has(cellIndex(t.x, t.y))) return t
      const next = { ...t }
      if (w === 1) delete next.weight
      else next.weight = w
      return next
    }),
  }
}

// ── what the editor shows ────────────────────────────────────────────────────────────────────────

/** The terrain a tile stands for in lists: its centre, else the terrain most of its corners have. */
export function mainTerrainOf(tile: AutotileTile): string | null {
  if (tile.center) return tile.center
  const counts = new Map<string, number>()
  for (const id of Object.values(tile.bits)) if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
  let best: string | null = null
  let most = 0
  for (const [id, n] of counts) if (n > most) [best, most] = [id, n]
  return best
}

/**
 * The tile that shows a terrain best (its swatch): the one whose parts are all that terrain, the heaviest of those first;
 * else the one with the most parts of it.
 */
export function terrainSwatchTile(set: AutotileSet, terrain: string): AutotileTile | null {
  const parts = partsOfMode(set.mode)
  let best: AutotileTile | null = null
  let bestScore = -1
  for (const t of set.tiles) {
    const score = parts.reduce((n, p) => n + ((p === 'center' ? t.center : t.bits[p]) === terrain ? 1 : 0), 0)
    const better = score > bestScore || (score === bestScore && best && (t.weight ?? 1) > (best.weight ?? 1))
    if (score > 0 && better) [best, bestScore] = [t, score]
  }
  return best
}

// ── the solver ───────────────────────────────────────────────────────────────────────────────────

export interface AutotilePaint {
  set: AutotileSet
  /** The tileset the set belongs to (its file name: what painted tiles store). */
  tilesetId: string
  /** The tile the layer holds at a map column and row (undefined = empty). */
  read: (x: number, y: number) => AutotileTileRef | undefined
  /** The cells painted, in stroke order. */
  cells: readonly Cell[]
  /** The terrain painted; null clears the cells (the eraser) and repairs the cells around. */
  terrain: string | null
  /** Path painting (`blob` / `sides`): painted cells join only the cells before and after them in `cells`. */
  path?: boolean
  /** Path painting: the cell the stroke was at before `cells` (the first painted cell joins it). */
  prev?: Cell | null
  /** For the weighted pick among equal tiles (tests pass their own). */
  random?: () => number
}

/** A cell to write: the new tile, or null to clear it. */
export interface AutotileWrite {
  x: number
  y: number
  tile: AutotileTileRef | null
}

/** Weighted pick (weight 0 only when all are 0). */
function pick(tiles: readonly AutotileTile[], random: () => number): AutotileTile {
  const total = tiles.reduce((n, t) => n + (t.weight ?? 1), 0)
  if (total <= 0) return tiles[Math.min(tiles.length - 1, Math.floor(random() * tiles.length))]
  let r = random() * total
  for (const t of tiles) {
    r -= t.weight ?? 1
    if (r < 0) return t
  }
  return tiles[tiles.length - 1]
}

const sameTile = (a: AutotileTileRef | undefined, b: AutotileTileRef): boolean => !!a && a.tilesetId === b.tilesetId && a.x === b.x && a.y === b.y

/**
 * The best tile among `candidates` by `score`; the current tile when it already scores best (variants never re-roll), else a
 * weighted pick among the best. Null when there is no candidate.
 */
function choose(candidates: readonly AutotileTile[], score: (t: AutotileTile) => number, current: AutotileTile | undefined, random: () => number): AutotileTile | null {
  if (candidates.length === 0) return null
  let best = -Infinity
  let top: AutotileTile[] = []
  for (const t of candidates) {
    const s = score(t)
    if (s > best) [best, top] = [s, [t]]
    else if (s === best) top.push(t)
  }
  if (current && top.includes(current)) return current
  return pick(top, random)
}

/**
 * Paints a terrain (or clears cells) with an autotile set: the cells to write so that the painted cells and the cells around
 * them show the right edges and corners. Reads the layer through `read` only; writes nothing itself. See docs/autotiles.md
 * "The solver".
 */
export function paintAutotile(input: AutotilePaint): AutotileWrite[] {
  if (input.cells.length === 0) return []
  return input.set.mode === 'corners' ? paintCorners(input) : paintCells(input)
}

/** The set's tile under a cell, if the cell holds a tile of the set. */
function setTileReader(input: AutotilePaint): (x: number, y: number) => AutotileTile | undefined {
  const byPlace = new Map(input.set.tiles.map((t) => [cellIndex(t.x, t.y), t]))
  return (x, y) => {
    const ref = input.read(x, y)
    return ref && ref.tilesetId === input.tilesetId ? byPlace.get(cellIndex(ref.x, ref.y)) : undefined
  }
}

const refOf = (input: AutotilePaint, t: AutotileTile): AutotileTileRef => ({ tilesetId: input.tilesetId, x: t.x, y: t.y })

/** `blob` and `sides`: terrains live on cells, joins on the sides between them. */
function paintCells(input: AutotilePaint): AutotileWrite[] {
  const { set, terrain } = input
  const random = input.random ?? Math.random
  const setTile = setTileReader(input)
  const bits = bitsOfMode(set.mode)
  // Stroke position of each painted cell (the first time it is reached).
  const painted = new Map<string, number>()
  input.cells.forEach((c, i) => {
    if (!painted.has(cellIndex(c.x, c.y))) painted.set(cellIndex(c.x, c.y), i)
  })
  const strokeAt = (x: number, y: number) => painted.get(cellIndex(x, y))
  const terrainAt = (x: number, y: number): string | null => (strokeAt(x, y) !== undefined ? terrain : setTile(x, y)?.center ?? null)

  /** Whether a cell's tile joins toward its neighbour now (its bit on that side is its own terrain). */
  const facing = (x: number, y: number, bit: AutotileBit): boolean => {
    const t = setTile(x, y)
    return !!t && !!t.center && t.bits[bit] === t.center
  }
  const sideBetween = (ax: number, ay: number, bx: number, by: number): AutotileBit | null => {
    for (const bit of SIDE_BITS) if (ax + BIT_OFFSET[bit].dx === bx && ay + BIT_OFFSET[bit].dy === by) return bit
    return null
  }
  /** Whether two side-by-side cells join (docs/autotiles.md "The solver"). */
  const joined = (ax: number, ay: number, bx: number, by: number): boolean => {
    const ta = terrainAt(ax, ay)
    if (ta === null || ta !== terrainAt(bx, by)) return false
    const bit = sideBetween(ax, ay, bx, by)
    if (!bit) return false
    const pa = strokeAt(ax, ay)
    const pb = strokeAt(bx, by)
    if (!input.path) return pa !== undefined || pb !== undefined || facing(ax, ay, bit) || facing(bx, by, OPPOSITE_BIT[bit])
    if (pa !== undefined && pb !== undefined) return Math.abs(pa - pb) === 1
    const prev = input.prev
    if (pa !== undefined) return (pa === 0 && !!prev && prev.x === bx && prev.y === by) || facing(bx, by, OPPOSITE_BIT[bit])
    if (pb !== undefined) return (pb === 0 && !!prev && prev.x === ax && prev.y === ay) || facing(ax, ay, bit)
    return facing(ax, ay, bit) || facing(bx, by, OPPOSITE_BIT[bit])
  }

  /** What a cell of terrain `own` wants on each bit. */
  const wanted = (x: number, y: number, own: string): Partial<Record<AutotileBit, string | null>> => {
    const want: Partial<Record<AutotileBit, string | null>> = {}
    for (const bit of bits) {
      const { dx, dy } = BIT_OFFSET[bit]
      if (isSide(bit)) {
        const other = terrainAt(x + dx, y + dy)
        want[bit] = joined(x, y, x + dx, y + dy) ? own : other === own ? null : other
        continue
      }
      const [s1, s2] = CORNER_SIDES[bit]
      const a = { x: x + BIT_OFFSET[s1].dx, y: y + BIT_OFFSET[s1].dy }
      const b = { x: x + BIT_OFFSET[s2].dx, y: y + BIT_OFFSET[s2].dy }
      const d = { x: x + dx, y: y + dy }
      if (joined(x, y, a.x, a.y) && joined(x, y, b.x, b.y) && joined(a.x, a.y, d.x, d.y) && joined(b.x, b.y, d.x, d.y)) want[bit] = own
      else want[bit] = [terrainAt(d.x, d.y), terrainAt(a.x, a.y), terrainAt(b.x, b.y)].find((t) => t !== null && t !== own) ?? null
    }
    return want
  }

  const byCenter = new Map<string, AutotileTile[]>()
  for (const t of set.tiles) if (t.center) byCenter.set(t.center, [...(byCenter.get(t.center) ?? []), t])

  // The painted cells and the neighbours their bits look at.
  const solve: Cell[] = []
  const queued = new Set<string>()
  const queue = (x: number, y: number) => {
    if (queued.has(cellIndex(x, y))) return
    queued.add(cellIndex(x, y))
    solve.push({ x, y })
  }
  for (const c of input.cells) {
    queue(c.x, c.y)
    for (const bit of bits) queue(c.x + BIT_OFFSET[bit].dx, c.y + BIT_OFFSET[bit].dy)
  }

  const writes: AutotileWrite[] = []
  for (const { x, y } of solve) {
    const isPainted = strokeAt(x, y) !== undefined
    const own = terrainAt(x, y)
    if (own === null) {
      if (isPainted && input.read(x, y)) writes.push({ x, y, tile: null })
      continue
    }
    const want = wanted(x, y, own)
    const score = (t: AutotileTile): number => {
      let s = 0
      for (const bit of bits) {
        const have = t.bits[bit] ?? null
        const w = want[bit] ?? null
        if ((have === own) === (w === own)) s += isSide(bit) ? 100 : 10
        if (have === w) s += 1
      }
      return s
    }
    const current = setTile(x, y)
    const chosen = choose(byCenter.get(own) ?? [], score, current?.center === own ? current : undefined, random)
    if (!chosen) continue
    const ref = refOf(input, chosen)
    if (!sameTile(input.read(x, y), ref)) writes.push({ x, y, tile: ref })
  }
  return writes
}

/** `corners`: terrains live on the grid's vertices; a cell's tile is the one whose four corners match. */
function paintCorners(input: AutotilePaint): AutotileWrite[] {
  const { set, terrain } = input
  const random = input.random ?? Math.random
  const setTile = setTileReader(input)
  // The vertex at the top-left of cell (x, y) is (x, y); a cell's corners are its own vertex and the three after it.
  const CORNER_VERTEX: Record<string, { dx: number; dy: number }> = { nw: { dx: 0, dy: 0 }, ne: { dx: 1, dy: 0 }, sw: { dx: 0, dy: 1 }, se: { dx: 1, dy: 1 } }
  // The first terrain is the set's background: the ground a rim drawn on empty cells blends into.
  const background = set.terrains[0]?.id ?? null
  const paintedVertices = new Set<string>()
  const paintedCells = new Set<string>()
  for (const c of input.cells) {
    paintedCells.add(cellIndex(c.x, c.y))
    for (const bit of CORNER_BITS) paintedVertices.add(cellIndex(c.x + CORNER_VERTEX[bit].dx, c.y + CORNER_VERTEX[bit].dy))
  }
  /** A vertex's terrain: the painted one, else the label of the first tile of the set around it, else nothing. */
  const vertexAt = (vx: number, vy: number): string | null => {
    if (paintedVertices.has(cellIndex(vx, vy))) return terrain
    for (const bit of CORNER_BITS) {
      // The cell that has this vertex as its `bit` corner.
      const t = setTile(vx - CORNER_VERTEX[bit].dx, vy - CORNER_VERTEX[bit].dy)
      if (t) return t.bits[bit] ?? null
    }
    return null
  }

  const writes: AutotileWrite[] = []
  const done = new Set<string>()
  for (const c of input.cells) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = c.x + dx
        const y = c.y + dy
        if (done.has(cellIndex(x, y))) continue
        done.add(cellIndex(x, y))
        const isPainted = paintedCells.has(cellIndex(x, y))
        const current = setTile(x, y)
        // A tile of no set is only painted over by a terrain (the rim of a painted cell), never by clearing.
        if (!isPainted && !current && terrain === null) continue
        const found: Partial<Record<AutotileBit, string | null>> = {}
        for (const bit of CORNER_BITS) found[bit] = vertexAt(x + CORNER_VERTEX[bit].dx, y + CORNER_VERTEX[bit].dy)
        const fill = mostOf(found)
        if (fill === null) {
          if ((isPainted || current) && input.read(x, y)) writes.push({ x, y, tile: null })
          continue
        }
        // A corner with nothing on it: while painting it is the far side of a rim, which blends into the background; while
        // clearing it is a corner just emptied, which takes the cell's main terrain.
        const want: Partial<Record<AutotileBit, string>> = {}
        for (const bit of CORNER_BITS) want[bit] = found[bit] ?? (terrain === null ? fill : background ?? fill)
        // An empty cell beside the painted ones that would only be background stays empty: painting the background never spreads.
        if (!isPainted && !current && CORNER_BITS.every((bit) => want[bit] === background)) continue
        const score = (t: AutotileTile): number => CORNER_BITS.reduce((s, bit) => s + ((t.bits[bit] ?? null) === want[bit] ? 10 : 0), 0)
        const chosen = choose(set.tiles, score, current, random)
        if (!chosen) continue
        const ref = refOf(input, chosen)
        if (!sameTile(input.read(x, y), ref)) writes.push({ x, y, tile: ref })
      }
    }
  }
  return writes
}

/** The terrain most of the corners want (the first of equals), or null. */
function mostOf(want: Partial<Record<AutotileBit, string | null>>): string | null {
  const counts = new Map<string, number>()
  for (const bit of CORNER_BITS) {
    const t = want[bit]
    if (t) counts.set(t, (counts.get(t) ?? 0) + 1)
  }
  let best: string | null = null
  let most = 0
  for (const [t, n] of counts) if (n > most) [best, most] = [t, n]
  return best
}

/** The cells from one cell to another, each a side-step from the last (a path never goes diagonally), both ends included. */
export function cellsOnPath(from: Cell, to: Cell): Cell[] {
  const out: Cell[] = [{ x: from.x, y: from.y }]
  let { x, y } = from
  const dx = Math.abs(to.x - from.x)
  const dy = Math.abs(to.y - from.y)
  const sx = Math.sign(to.x - from.x)
  const sy = Math.sign(to.y - from.y)
  // Walk the line, stepping along x or y (whichever keeps closer to it) one cell at a time.
  for (let i = 0, ix = 0, iy = 0; i < dx + dy && i < 8192; i++) {
    if ((0.5 + ix) / Math.max(dx, 1e-9) < (0.5 + iy) / Math.max(dy, 1e-9)) {
      x += sx
      ix++
    } else {
      y += sy
      iy++
    }
    out.push({ x, y })
  }
  return out
}
