// A tile's **Movement** (docs/traversal-plan.md, docs/tilesets.md "Movement"): how walking on it, or into it, moves a character
// besides the plain step. A slope (sideways stairs, a ramp) also takes them up or down while they walk sideways, a ledge is
// hopped off one way and solid any other, a climb (ladder, vines) is walked facing up with the character's `climb` animations.
//
// It is `TileData.movement`, exported per cell as a tile layer's `moves` property (so a big or shifted tile counts wherever it is
// drawn) and read by game/src/world/tileMoves.ts. The way over slopes (`slopeY`) is here, pure, for the game and its tests.
// Pure; type-strippable (no enums).

import { isRecord } from './engine/util.ts'

export type MoveDirection = 'up' | 'down' | 'left' | 'right'
const DIRECTIONS: readonly MoveDirection[] = ['up', 'down', 'left', 'right']

/** Walking sideways on it also goes up toward the side `up`: `rise` pixels for every 32 walked. */
export interface SlopeMovement {
  kind: 'slope'
  up: 'left' | 'right'
  rise: number
  /** Times the walking speed; absent = 1. */
  speed?: number
}
/** Walked into going `hop`, a character hops over it to the first tile past it; from any other side it is solid. */
export interface LedgeMovement {
  kind: 'ledge'
  hop: MoveDirection
}
/** Walked on facing up, with the character's `climb.walk` / `climb.idle` animations. */
export interface ClimbMovement {
  kind: 'climb'
  speed?: number
}
export type TileMovement = SlopeMovement | LedgeMovement | ClimbMovement
export type TileMovementKind = TileMovement['kind']
export const TILE_MOVEMENT_KINDS: readonly TileMovementKind[] = ['slope', 'ledge', 'climb']

/** The named steepnesses of a slope (pixels up per 32 px): one tile up for every two walked, and for every one (45°). */
export const GENTLE_RISE = 16
export const STEEP_RISE = 32
export const MAX_RISE = 96
export const MIN_TILE_SPEED = 0.1
export const MAX_TILE_SPEED = 3

/** What a tile gets when a kind is picked. */
export const DEFAULT_TILE_MOVEMENT: Readonly<Record<TileMovementKind, TileMovement>> = {
  slope: { kind: 'slope', up: 'right', rise: STEEP_RISE },
  ledge: { kind: 'ledge', hop: 'down' },
  climb: { kind: 'climb' },
}

const speedOf = (raw: unknown): { speed?: number } =>
  typeof raw === 'number' && Number.isFinite(raw) && raw >= MIN_TILE_SPEED && raw <= MAX_TILE_SPEED && raw !== 1 ? { speed: Math.round(raw * 100) / 100 } : {}

/** A tile's movement as read from metadata or an exported map; undefined = none (or not one). */
export function cleanTileMovement(raw: unknown): TileMovement | undefined {
  if (!isRecord(raw)) return undefined
  if (raw.kind === 'slope') {
    const rise = typeof raw.rise === 'number' && Number.isFinite(raw.rise) ? Math.min(MAX_RISE, Math.max(1, Math.round(raw.rise))) : STEEP_RISE
    return { kind: 'slope', up: raw.up === 'left' ? 'left' : 'right', rise, ...speedOf(raw.speed) }
  }
  if (raw.kind === 'ledge') return { kind: 'ledge', hop: DIRECTIONS.includes(raw.hop as MoveDirection) ? (raw.hop as MoveDirection) : 'down' }
  if (raw.kind === 'climb') return { kind: 'climb', ...speedOf(raw.speed) }
  return undefined
}

const FLIP_H: Record<MoveDirection, MoveDirection> = { left: 'right', right: 'left', up: 'up', down: 'down' }
const FLIP_V: Record<MoveDirection, MoveDirection> = { left: 'left', right: 'right', up: 'down', down: 'up' }
const TRANSPOSE: Record<MoveDirection, MoveDirection> = { left: 'up', up: 'left', right: 'down', down: 'right' }

/** The movement of a flipped or turned copy of a tile (an alternative: transpose first, then the flips, as it is drawn). */
export function turnTileMovement(m: TileMovement, alt: { flipH?: boolean; flipV?: boolean; transpose?: boolean } | undefined): TileMovement {
  if (!alt || (!alt.flipH && !alt.flipV && !alt.transpose)) return m
  if (m.kind === 'ledge') {
    let hop = alt.transpose ? TRANSPOSE[m.hop] : m.hop
    if (alt.flipH) hop = FLIP_H[hop]
    if (alt.flipV) hop = FLIP_V[hop]
    return { kind: 'ledge', hop }
  }
  if (m.kind === 'slope') {
    // Swapping x and y keeps which way the line leans and turns its steepness over; each flip leans it the other way.
    const rise = alt.transpose ? Math.min(MAX_RISE, Math.max(1, Math.round((32 * 32) / m.rise))) : m.rise
    const up = !!alt.flipH !== !!alt.flipV ? (m.up === 'left' ? 'right' : 'left') : m.up
    return { ...m, up, rise }
  }
  return m
}

/** A short text for lists and tooltips. */
export function tileMovementLabel(m: TileMovement): string {
  const speed = 'speed' in m && m.speed !== undefined ? `, ${m.speed}× speed` : ''
  if (m.kind === 'slope') return `Slope up to the ${m.up}, ${m.rise} px per tile${speed}`
  if (m.kind === 'ledge') return `Ledge, hop ${m.hop}`
  return `Climb${speed}`
}

// ── in an exported map ───────────────────────────────────────────────────────────────────────────

/** The property of an exported tile layer that holds its cells' movement (JSON of `LayerMoves`). */
export const MOVES_PROPERTY = 'moves'

/** The movement of a layer's cells: the different ones, and which of them each cell (index in the layer) has. */
export interface LayerMoves {
  kinds: TileMovement[]
  cells: Record<string, number>
}

/** Collects the movement of a layer's cells for its export. */
export class LayerMovesBuilder {
  private readonly kinds: TileMovement[] = []
  private readonly index = new Map<string, number>()
  private readonly cells: Record<string, number> = {}

  set(cell: number, movement: TileMovement): void {
    const key = JSON.stringify(movement)
    let at = this.index.get(key)
    if (at === undefined) {
      at = this.kinds.push(movement) - 1
      this.index.set(key, at)
    }
    this.cells[String(cell)] = at
  }

  /** null when no cell has one. */
  result(): LayerMoves | null {
    return this.kinds.length > 0 ? { kinds: this.kinds, cells: this.cells } : null
  }
}

// ── the way over slopes ──────────────────────────────────────────────────────────────────────────

/** The movement of the ground at a point in map pixels (undefined = plain ground). */
export type MovementAt = (x: number, y: number) => TileMovement | undefined

/** Slopes start and end at the edges of cells, the smallest of which are this big. */
const GRID = 8
const next = (v: number, sign: number): number => (sign > 0 ? Math.floor(v / GRID + 1e-9) * GRID + GRID : Math.ceil(v / GRID - 1e-9) * GRID - GRID)

/**
 * The slope under feet at (x, y). Feet stand on the bottom edge of their tile, so what is just above them counts first, then what
 * is just below (they stand on the top edge of a staircase going down from here).
 */
export function slopeAt(at: MovementAt, x: number, y: number): SlopeMovement | null {
  const above = at(x, y - 0.01)
  if (above?.kind === 'slope') return above
  const below = at(x, y + 0.01)
  return below?.kind === 'slope' ? below : null
}

/**
 * How high feet stand after walking sideways from (x, y) to `toX`: down or up every slope on the way. The way is cut where cells
 * end, so walking back ends exactly where it began, whatever the length of a frame's step. Without a slope on the way it is
 * `y` itself, to the last digit: a different height means there is one.
 */
export function slopeY(at: MovementAt, x: number, y: number, toX: number): number {
  const sign = Math.sign(toX - x)
  if (sign === 0) return y
  let cx = x
  let cy = y
  let sloped = false
  for (let i = 0; i < 256 && (toX - cx) * sign > 1e-9; i++) {
    let nx = next(cx, sign)
    if ((nx - toX) * sign > 0) nx = toX
    // looked up in the middle of the piece, at the height it starts at
    const slope = slopeAt(at, (cx + nx) / 2, cy)
    if (!slope) {
      cx = nx
      continue
    }
    sloped = true
    // up the screen (y shrinks) when walking toward its high side
    const perPx = (slope.up === 'right' ? -sign : sign) * (slope.rise / 32)
    let ny = cy + perPx * Math.abs(nx - cx)
    const edge = next(cy, Math.sign(perPx))
    if ((ny - edge) * Math.sign(perPx) > 0) {
      // it reaches the next row of cells first
      nx = cx + sign * (Math.abs(edge - cy) / Math.abs(perPx))
      ny = edge
    }
    cx = nx
    cy = ny
  }
  return sloped ? Math.round(cy * 1e4) / 1e4 : y
}
