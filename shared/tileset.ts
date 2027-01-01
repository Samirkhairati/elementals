// The TileSet, Godot-style (docs/tilesets.md): every tileset picture of the project is an **atlas source** and the project's
// tilesets together are the one TileSet. A tileset's metadata (`project/tilesets/**/<name>.json`) says how its picture is cut
// (`atlas`: tile size, margins, separation) and holds the **TileData** of its tiles (`tiles`, keyed `"x,y"`): size in atlas
// cells, texture origin, modulate, z, y-sort origin, probability, collision, animation, custom data and alternative tiles.
// The project-wide settings (`project/tileset-settings.json`) hold the custom data layers and the saved patterns.
//
// The map's grid stays 32 px (the game moves on it): a tileset whose tiles are 16 px is drawn scaled to the 32 px cell, or 1:1 on
// a TileMap of 16 px cells (`cellSize`). TileData's pixels (texture origin, polygons, y-sort origin) are for a 32 px cell and
// scale with the cell.
// A tile bigger than one cell (`size`) is drawn with the bottom-left of its footprint on the painted cell's bottom-left
// (Tiled's convention), shifted by its texture origin (map pixels, + = right / down). Pure; type-strippable (no enums).

import { CELL_SIZES, isCellSize, type CellSize } from './cellKeys.ts'
import { isRecord } from './engine/util.ts'
import { cleanTileMovement, type TileMovement } from './tileMovement.ts'
import { cleanPresets, type ScatterPreset } from './scatter/recipe.ts'

/** The game's grid: every cell of a map is this many pixels. */
export const CELL = 32

export interface Size {
  w: number
  h: number
}
export interface Point {
  x: number
  y: number
}

/** How a tileset picture is cut into tiles (Godot's atlas source: texture region size, margins, separation). */
export interface TileAtlas {
  /** One tile in the picture's pixels (default 32 x 32; 16 x 16 art is drawn twice as big). */
  tileSize: Size
  /** Empty pixels left and above the first tile. */
  margin: Point
  /** Empty pixels between two tiles. */
  separation: Point
}
export const DEFAULT_ATLAS: TileAtlas = { tileSize: { w: CELL, h: CELL }, margin: { x: 0, y: 0 }, separation: { x: 0, y: 0 } }

/** A collision polygon in map pixels from the top-left of the drawn tile. */
export type TilePolygon = Point[]
/** `full`: the whole cell is solid; else polygons (convex or not, closed). */
export type TileCollision = 'full' | { polygons: TilePolygon[] }

export type TileAnimationMode = 'loop' | 'random'
export const TILE_ANIMATION_MODES: readonly TileAnimationMode[] = ['loop', 'random']
/**
 * An animated tile (Godot's animation columns / frames / speed): frame `i` is the tile `i` steps to the right, wrapping every
 * `columns` frames to the next row of tiles (each step the tile's own size). `random` starts each painted cell at another frame.
 */
export interface TileAnimation {
  frames: number
  /** Frames per row in the picture; 0 = all in one row. */
  columns: number
  /** Frames per second. */
  fps: number
  mode: TileAnimationMode
}

/** A value of a custom data layer. */
export type TileDataValue = string | number | boolean

/** An alternative tile (Godot): the same picture flipped, turned or tinted, with data of its own. Id 0 is the tile itself. */
export interface TileAlternative {
  id: number
  flipH?: boolean
  flipV?: boolean
  /** Swaps x and y (with the flips this gives the 90° turns, as in Godot and Tiled). */
  transpose?: boolean
  /** `#rrggbb` tint. */
  modulate?: string
  z?: number
  /** Custom data overriding the tile's. */
  data?: Record<string, TileDataValue>
}

/** What a tile is besides its picture (Godot's TileData). Every field is optional: absent = the default. */
export interface TileData {
  /** Atlas cells it covers (a 2 x 2 tree); default 1 x 1. The cells it covers are not tiles of their own. */
  size?: Size
  /** Texture origin: where it is drawn, in map pixels from its footprint (+ = right / down). */
  origin?: Point
  /** `#rrggbb` tint. */
  modulate?: string
  /** Draw order inside its layer (higher = in front). */
  z?: number
  /** Map pixels from the bottom of its cell where it sorts with characters while its layer y-sorts (+ = lower). */
  ySortOrigin?: number
  /** How often the brush picks it among tiles that fit as well (random painting, terrains); default 1. */
  probability?: number
  collision?: TileCollision
  /** How it moves who walks on it or into it: a slope, a ledge, a climb (shared/tileMovement.ts). */
  movement?: TileMovement
  animation?: TileAnimation
  /** Values of the custom data layers (tileset-settings.json). */
  data?: Record<string, TileDataValue>
  alternatives?: TileAlternative[]
}

/** The tileset metadata's Godot parts. */
export interface TilesetMeta {
  atlas: TileAtlas
  tiles: Record<string, TileData>
  /** The TileMap cell sizes it is offered for while painting (docs/tilesets.md "Cell size"); absent = every size. */
  cellSizes?: CellSize[]
}

/** What the editor stores of a tileset's metadata: only the keys given change, null takes one out. */
export interface TilesetMetaPatch {
  atlas?: TileAtlas | null
  tiles?: Record<string, TileData> | null
  cellSizes?: CellSize[] | null
}

export type CustomDataType = 'string' | 'bool' | 'int' | 'float'
export const CUSTOM_DATA_TYPES: readonly CustomDataType[] = ['string', 'bool', 'int', 'float']
export interface CustomDataLayer {
  name: string
  type: CustomDataType
}
/**
 * The built-in custom data layer `ground`: the kind of ground a tile is ("tall grass", "water", "sand"). The game reads it for
 * On Terrain and wild encounters wherever such a tile is painted (it replaces the Terrain node's kinds).
 */
export const GROUND_LAYER = 'ground'
export const BUILT_IN_DATA_LAYERS: readonly CustomDataLayer[] = [{ name: GROUND_LAYER, type: 'string' }]

/** A painted tile: tileset, column / row in its picture, alternative (0 / absent = the tile itself). */
export interface TileRef {
  tilesetId: string
  x: number
  y: number
  alt?: number
}

/** A saved arrangement of tiles (Godot's TileMapPattern), painted as one stamp. Cells are `"col,row"` from its top-left. */
export interface TilePattern {
  id: string
  name: string
  size: Size
  cells: Record<string, TileRef>
}

/** `project/tileset-settings.json`. */
export interface TilesetSettings {
  customData: CustomDataLayer[]
  patterns: TilePattern[]
  /** Saved recipes of Scatter nodes (docs/scatter.md "Presets"); absent = none. */
  scatter?: ScatterPreset[]
}
export const EMPTY_TILESET_SETTINGS: TilesetSettings = { customData: [], patterns: [] }

// ── reading and cleaning ─────────────────────────────────────────────────────────────────────────

const HEX = /^#[0-9a-f]{6}$/i
const int = (v: unknown, min: number, max: number): number | undefined => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined)
const num = (v: unknown, min: number, max: number): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined)
const cleanText = (v: unknown, max = 40): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')

export const tileKey = (x: number, y: number): string => `${x},${y}`
export function parseTileKey(key: string): Point | null {
  const m = /^(\d+),(\d+)$/.exec(key)
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null
}

/** The atlas as read from metadata: whole pixels, tiles 1-1024 px, margins and separations 0-256 px. */
export function cleanAtlas(raw: unknown): TileAtlas {
  if (!isRecord(raw)) return DEFAULT_ATLAS
  const size = isRecord(raw.tileSize) ? raw.tileSize : {}
  const margin = isRecord(raw.margin) ? raw.margin : {}
  const sep = isRecord(raw.separation) ? raw.separation : {}
  return {
    tileSize: { w: int(size.w, 1, 1024) ?? CELL, h: int(size.h, 1, 1024) ?? CELL },
    margin: { x: int(margin.x, 0, 256) ?? 0, y: int(margin.y, 0, 256) ?? 0 },
    separation: { x: int(sep.x, 0, 256) ?? 0, y: int(sep.y, 0, 256) ?? 0 },
  }
}

export const isDefaultAtlas = (a: TileAtlas): boolean =>
  a.tileSize.w === CELL && a.tileSize.h === CELL && a.margin.x === 0 && a.margin.y === 0 && a.separation.x === 0 && a.separation.y === 0

/** A value of a layer's type, or undefined when it does not fit. */
export function cleanDataValue(type: CustomDataType, v: unknown): TileDataValue | undefined {
  if (type === 'bool') return typeof v === 'boolean' ? v : undefined
  if (type === 'int') return typeof v === 'number' && Number.isInteger(v) ? v : undefined
  if (type === 'float') return typeof v === 'number' && Number.isFinite(v) ? v : undefined
  const s = typeof v === 'string' ? v.slice(0, 200) : undefined
  return s ? s : undefined
}

function cleanData(raw: unknown): Record<string, TileDataValue> | undefined {
  if (!isRecord(raw)) return undefined
  const out: Record<string, TileDataValue> = {}
  for (const [k, v] of Object.entries(raw)) {
    const name = cleanText(k)
    if (!name) continue
    if (typeof v === 'string' && v) out[name] = v.slice(0, 200)
    else if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) out[name] = v
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function cleanPoint(raw: unknown, limit: number): Point | null {
  if (!isRecord(raw)) return null
  const x = num(raw.x, -limit, limit)
  const y = num(raw.y, -limit, limit)
  return x === undefined || y === undefined ? null : { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 }
}

function cleanCollision(raw: unknown): TileCollision | undefined {
  if (raw === 'full') return 'full'
  if (!isRecord(raw) || !Array.isArray(raw.polygons)) return undefined
  const polygons: TilePolygon[] = []
  for (const p of raw.polygons.slice(0, 16)) {
    if (!Array.isArray(p)) continue
    const pts = p.slice(0, 64).map((q) => cleanPoint(q, 4096)).filter((q): q is Point => q !== null)
    if (pts.length >= 3) polygons.push(pts)
  }
  return polygons.length > 0 ? { polygons } : undefined
}

function cleanAnimation(raw: unknown): TileAnimation | undefined {
  if (!isRecord(raw)) return undefined
  const frames = int(raw.frames, 2, 256)
  if (frames === undefined) return undefined
  const mode = raw.mode === 'random' ? 'random' : 'loop'
  return { frames, columns: int(raw.columns, 0, 256) ?? 0, fps: num(raw.fps, 0.1, 60) ?? 6, mode }
}

function cleanAlternatives(raw: unknown): TileAlternative[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: TileAlternative[] = []
  const seen = new Set<number>()
  for (const a of raw.slice(0, 64)) {
    if (!isRecord(a)) continue
    const id = int(a.id, 1, 4095)
    if (id === undefined || seen.has(id)) continue
    seen.add(id)
    const alt: TileAlternative = { id }
    if (a.flipH === true) alt.flipH = true
    if (a.flipV === true) alt.flipV = true
    if (a.transpose === true) alt.transpose = true
    if (typeof a.modulate === 'string' && HEX.test(a.modulate) && a.modulate.toLowerCase() !== '#ffffff') alt.modulate = a.modulate.toLowerCase()
    const z = int(a.z, -1000, 1000)
    if (z) alt.z = z
    const data = cleanData(a.data)
    if (data) alt.data = data
    out.push(alt)
  }
  return out.length > 0 ? out.sort((p, q) => p.id - q.id) : undefined
}

/** One tile's data as read from metadata: wrong or default fields left out; undefined when nothing is left. */
export function cleanTileData(raw: unknown): TileData | undefined {
  if (!isRecord(raw)) return undefined
  const out: TileData = {}
  if (isRecord(raw.size)) {
    const w = int(raw.size.w, 1, 64) ?? 1
    const h = int(raw.size.h, 1, 64) ?? 1
    if (w !== 1 || h !== 1) out.size = { w, h }
  }
  const origin = cleanPoint(raw.origin, 4096)
  if (origin && (origin.x !== 0 || origin.y !== 0)) out.origin = origin
  if (typeof raw.modulate === 'string' && HEX.test(raw.modulate) && raw.modulate.toLowerCase() !== '#ffffff') out.modulate = raw.modulate.toLowerCase()
  const z = int(raw.z, -1000, 1000)
  if (z) out.z = z
  const ySort = num(raw.ySortOrigin, -4096, 4096)
  if (ySort) out.ySortOrigin = ySort
  const probability = num(raw.probability, 0, 1000)
  if (probability !== undefined && probability !== 1) out.probability = probability
  const collision = cleanCollision(raw.collision)
  if (collision) out.collision = collision
  const movement = cleanTileMovement(raw.movement)
  if (movement) out.movement = movement
  const animation = cleanAnimation(raw.animation)
  if (animation) out.animation = animation
  const data = cleanData(raw.data)
  if (data) out.data = data
  const alternatives = cleanAlternatives(raw.alternatives)
  if (alternatives) out.alternatives = alternatives
  return Object.keys(out).length > 0 ? out : undefined
}

/**
 * The tiles' data as read from metadata: keys `"x,y"` only, empty ones left out, and a tile covered by a bigger tile placed
 * earlier (in key order) dropped, so footprints never overlap.
 */
export function cleanTiles(raw: unknown): Record<string, TileData> {
  const out: Record<string, TileData> = {}
  if (!isRecord(raw)) return out
  const covered = new Set<string>()
  const entries = Object.entries(raw)
    .map(([k, v]) => ({ at: parseTileKey(k), v }))
    .filter((e): e is { at: Point; v: unknown } => e.at !== null)
    .sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x)
  for (const { at, v } of entries) {
    const key = tileKey(at.x, at.y)
    if (covered.has(key)) continue
    const data = cleanTileData(v)
    if (!data) continue
    const size = data.size ?? { w: 1, h: 1 }
    const cells = footprintCells(at, size)
    if (cells.some((c) => covered.has(tileKey(c.x, c.y)))) {
      const { size: _drop, ...rest } = data
      if (Object.keys(rest).length > 0) out[key] = rest
      covered.add(key)
      continue
    }
    for (const c of cells) covered.add(tileKey(c.x, c.y))
    out[key] = data
  }
  return out
}

/** The cell sizes a tileset is offered for, biggest first; undefined = every size (none left would make it unusable). */
export function cleanCellSizes(raw: unknown): CellSize[] | undefined {
  const sizes = Array.isArray(raw) ? CELL_SIZES.filter((size) => raw.includes(size)) : []
  return sizes.length === 0 || sizes.length === CELL_SIZES.length ? undefined : sizes
}

export function cleanTilesetMeta(raw: unknown): TilesetMeta {
  const r = isRecord(raw) ? raw : {}
  const cellSizes = cleanCellSizes(r.cellSizes)
  return { atlas: cleanAtlas(r.atlas), tiles: cleanTiles(r.tiles), ...(cellSizes && { cellSizes }) }
}

/** Whether a tileset is offered for a TileMap of `size` px cells. */
export const paintsAt = (tileset: Pick<TilesetMeta, 'cellSizes'>, size: CellSize): boolean => tileset.cellSizes?.includes(size) ?? true

/**
 * The cell size that suits a tileset better than `size`, or null when `size` is fine: one it is offered for when it is not
 * offered for `size`; else, while the author has not picked its sizes, its tiles' own size in the picture.
 */
export function betterCellSize(tileset: { atlas?: TileAtlas; cellSizes?: readonly CellSize[] }, size: CellSize): CellSize | null {
  const { w, h } = (tileset.atlas ?? DEFAULT_ATLAS).tileSize
  const natural = w === h && isCellSize(w) ? w : null
  const { cellSizes } = tileset
  if (cellSizes) return cellSizes.includes(size) ? null : natural && cellSizes.includes(natural) ? natural : (cellSizes[0] ?? null)
  return natural === size ? null : natural
}

function cleanTileRef(raw: unknown): TileRef | null {
  if (!isRecord(raw) || typeof raw.tilesetId !== 'string' || !raw.tilesetId) return null
  const x = int(raw.x, 0, 4095)
  const y = int(raw.y, 0, 4095)
  if (x === undefined || y === undefined) return null
  const alt = int(raw.alt, 1, 4095)
  return alt ? { tilesetId: raw.tilesetId, x, y, alt } : { tilesetId: raw.tilesetId, x, y }
}

export function cleanTilesetSettings(raw: unknown): TilesetSettings {
  if (!isRecord(raw)) return EMPTY_TILESET_SETTINGS
  const customData: CustomDataLayer[] = []
  const names = new Set(BUILT_IN_DATA_LAYERS.map((l) => l.name))
  if (Array.isArray(raw.customData)) {
    for (const l of raw.customData) {
      if (!isRecord(l)) continue
      const name = cleanText(l.name)
      if (!name || names.has(name)) continue
      names.add(name)
      customData.push({ name, type: (CUSTOM_DATA_TYPES as readonly unknown[]).includes(l.type) ? (l.type as CustomDataType) : 'string' })
    }
  }
  const patterns: TilePattern[] = []
  const ids = new Set<string>()
  if (Array.isArray(raw.patterns)) {
    for (const p of raw.patterns) {
      if (!isRecord(p) || typeof p.id !== 'string' || !p.id || ids.has(p.id)) continue
      const w = int(isRecord(p.size) ? p.size.w : undefined, 1, 256)
      const h = int(isRecord(p.size) ? p.size.h : undefined, 1, 256)
      if (!w || !h) continue
      const cells: Record<string, TileRef> = {}
      if (isRecord(p.cells)) {
        for (const [k, v] of Object.entries(p.cells)) {
          const at = parseTileKey(k)
          const ref = cleanTileRef(v)
          if (at && ref && at.x < w && at.y < h) cells[k] = ref
        }
      }
      if (Object.keys(cells).length === 0) continue
      ids.add(p.id)
      patterns.push({ id: p.id, name: cleanText(p.name) || 'Pattern', size: { w, h }, cells })
    }
  }
  // (`vegetation`: what the presets were called before the node was named Scatter)
  const scatter = cleanPresets(raw.scatter ?? raw.vegetation)
  return { customData, patterns, ...(scatter.length > 0 ? { scatter } : {}) }
}

/** Every custom data layer: the built-in ones first. */
export const dataLayersOf = (settings: TilesetSettings): CustomDataLayer[] => [...BUILT_IN_DATA_LAYERS, ...settings.customData]

// ── geometry ─────────────────────────────────────────────────────────────────────────────────────

/** The atlas cells a tile of `size` at `at` covers. */
export function footprintCells(at: Point, size: Size): Point[] {
  const out: Point[] = []
  for (let dy = 0; dy < size.h; dy++) for (let dx = 0; dx < size.w; dx++) out.push({ x: at.x + dx, y: at.y + dy })
  return out
}

/** Columns and rows of tiles the atlas cuts a picture of `width` x `height` into. */
export function atlasGrid(atlas: TileAtlas, width: number, height: number): { cols: number; rows: number } {
  const step = (n: number, size: number, margin: number, sep: number) => Math.max(0, Math.floor((n - margin + sep) / (size + sep)))
  return { cols: step(width, atlas.tileSize.w, atlas.margin.x, atlas.separation.x), rows: step(height, atlas.tileSize.h, atlas.margin.y, atlas.separation.y) }
}

/** How much bigger a picture pixel is drawn on a layer of `cell` px cells (cell / tile size). */
export const atlasScale = (atlas: TileAtlas, cell = CELL): Point => ({ x: cell / atlas.tileSize.w, y: cell / atlas.tileSize.h })

/** The picture pixels of the atlas cell `x, y` spanning `size` cells (separations inside it included). */
export function atlasRect(atlas: TileAtlas, x: number, y: number, size: Size = { w: 1, h: 1 }): { x: number; y: number; w: number; h: number } {
  const { tileSize: t, margin: m, separation: s } = atlas
  return { x: m.x + x * (t.w + s.x), y: m.y + y * (t.h + s.y), w: size.w * t.w + (size.w - 1) * s.x, h: size.h * t.h + (size.h - 1) * s.y }
}

/** The atlas cell under picture pixel `px, py`, or null on a margin or a separation. */
export function atlasCellAt(atlas: TileAtlas, px: number, py: number): Point | null {
  const { tileSize: t, margin: m, separation: s } = atlas
  const fx = px - m.x
  const fy = py - m.y
  if (fx < 0 || fy < 0) return null
  const x = Math.floor(fx / (t.w + s.x))
  const y = Math.floor(fy / (t.h + s.y))
  if (fx - x * (t.w + s.x) >= t.w || fy - y * (t.h + s.y) >= t.h) return null
  return { x, y }
}

/** The tile whose footprint covers atlas cell `x, y` (itself when it is a tile's own cell), with its data. */
export function tileOwnerAt(tiles: Readonly<Record<string, TileData>>, x: number, y: number): { x: number; y: number; data: TileData | undefined } {
  const own = tiles[tileKey(x, y)]
  if (own) return { x, y, data: own }
  for (const [key, data] of Object.entries(tiles)) {
    if (!data.size) continue
    const at = parseTileKey(key)
    if (at && x >= at.x && y >= at.y && x < at.x + data.size.w && y < at.y + data.size.h) return { x: at.x, y: at.y, data }
  }
  return { x, y, data: undefined }
}

export const sizeOf = (data: TileData | undefined): Size => data?.size ?? { w: 1, h: 1 }

/** An alternative of a tile (0 / absent / unknown = none). */
export function alternativeOf(data: TileData | undefined, alt: number | undefined): TileAlternative | undefined {
  if (!alt || !data?.alternatives) return undefined
  return data.alternatives.find((a) => a.id === alt)
}

/** A tile's value of a custom data layer (its alternative's own first). */
export function tileDataValue(data: TileData | undefined, alt: number | undefined, layer: string): TileDataValue | undefined {
  const own = alternativeOf(data, alt)?.data?.[layer]
  return own !== undefined ? own : data?.data?.[layer]
}

/**
 * Where a painted tile draws, in map pixels: the footprint (`size` cells) with its bottom-left on the cell's bottom-left,
 * moved by the texture origin. Flips and turns happen inside this box. `cell`: the layer's cell size, which `col`, `row` count.
 */
export function tileDrawBox(data: TileData | undefined, col: number, row: number, cell = CELL): { x: number; y: number; w: number; h: number } {
  const size = sizeOf(data)
  const o = data?.origin ?? { x: 0, y: 0 }
  const k = cell / CELL
  return { x: col * cell + o.x * k, y: (row + 1) * cell - size.h * cell + o.y * k, w: size.w * cell, h: size.h * cell }
}

/** The atlas cell shown by an animated tile at `timeMs` (a cell's `seed` offsets the start in `random` mode). */
export function animationFrame(data: TileData | undefined, x: number, y: number, timeMs: number, seed = 0): Point {
  const a = data?.animation
  if (!a) return { x, y }
  const start = a.mode === 'random' ? Math.abs(Math.floor(seed)) % a.frames : 0
  return animationCells(data, x, y)[(Math.floor((timeMs / 1000) * a.fps) + start) % a.frames]
}

/** The atlas cells of an animated tile's frames, in order (a big tile's: the top-left cell of each); none without an animation. */
export function animationCells(data: TileData | undefined, x: number, y: number): Point[] {
  const a = data?.animation
  if (!a) return []
  const size = sizeOf(data)
  const cols = a.columns > 0 ? a.columns : a.frames
  return Array.from({ length: a.frames }, (_, i) => ({ x: x + (i % cols) * size.w, y: y + Math.floor(i / cols) * size.h }))
}

/** A cell's stable number (for random animation starts and scatter). */
export const cellSeed = (col: number, row: number): number => ((col * 73856093) ^ (row * 19349663)) >>> 0

// ── editing ──────────────────────────────────────────────────────────────────────────────────────

/** The tiles with `x, y`'s data replaced (null / empty = removed). */
export function withTileData(tiles: Readonly<Record<string, TileData>>, x: number, y: number, data: TileData | null): Record<string, TileData> {
  const next = { ...tiles }
  const clean = data ? cleanTileData(data) : undefined
  if (clean) next[tileKey(x, y)] = clean
  else delete next[tileKey(x, y)]
  return next
}

/** One tile's data changed by `patch` (an undefined field is removed). */
export function patchTileData(tiles: Readonly<Record<string, TileData>>, x: number, y: number, patch: Partial<TileData>): Record<string, TileData> {
  const owner = tileOwnerAt(tiles, x, y)
  const merged: Record<string, unknown> = { ...(owner.data ?? {}) }
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete merged[k]
    else merged[k] = v
  }
  return withTileData(tiles, owner.x, owner.y, merged as TileData)
}

/**
 * Makes one tile of the cells `x, y` .. `x+w-1, y+h-1` (Godot's merge): the top-left keeps its data and takes the size,
 * the other tiles' data and every tile whose footprint reaches into the rectangle are dropped.
 */
export function mergeTiles(tiles: Readonly<Record<string, TileData>>, x: number, y: number, w: number, h: number): Record<string, TileData> {
  const inRect = (p: Point, s: Size) => p.x < x + w && p.x + s.w > x && p.y < y + h && p.y + s.h > y
  const next: Record<string, TileData> = {}
  const own = tiles[tileKey(x, y)]
  for (const [key, data] of Object.entries(tiles)) {
    const at = parseTileKey(key)
    if (!at || key === tileKey(x, y)) continue
    if (!inRect(at, sizeOf(data))) next[key] = data
  }
  const size = w === 1 && h === 1 ? undefined : { w, h }
  const merged = cleanTileData({ ...(own ?? {}), size })
  if (merged) next[tileKey(x, y)] = merged
  return next
}

/** A free alternative id of a tile. */
export const nextAlternativeId = (data: TileData | undefined): number => Math.max(0, ...(data?.alternatives ?? []).map((a) => a.id)) + 1
