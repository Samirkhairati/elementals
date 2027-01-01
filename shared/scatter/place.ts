// Where the plants of a Scatter node stand (docs/scatter.md "Where the plants stand"). Everything comes from the seed and the place
// itself: the same map always grows the same plants, painting one corner never moves the ones elsewhere, and any few rows can be
// worked out without the rest. Pure.

import { pointInPolygon, type ShapePoint } from '../collisionShapes.ts'
import type { ScatterPlant, ScatterRecipe } from './recipe.ts'

export const TILE = 32

/** One plant: its foot in map pixels. */
export interface Plant {
  x: number
  y: number
  /** Which of the recipe's plants. */
  kind: number
  scale: number
  flip: boolean
  /** 0..1, its own: when it swings with the wind style `random`. */
  phase: number
}

/** The area plants grow in: painted cells and closed shapes, map pixels. */
export interface ScatterArea {
  /** The size of its painted cells in pixels: 32, or finer (16, 8). */
  cell: number
  /** The painted cells of a row as sorted runs [first column, how many]. */
  rows: ReadonlyMap<number, readonly (readonly [number, number])[]>
  shapes: readonly (readonly ShapePoint[])[]
  /** The box around all of it; null = nothing painted or drawn. */
  box: { left: number; top: number; right: number; bottom: number } | null
}

/** The runs of painted cells as they are stored in an exported map: [row, first column, how many]. */
export type CellRun = readonly [number, number, number]

export function cellRuns(cells: Iterable<{ col: number; row: number }>): CellRun[] {
  const rows = new Map<number, Set<number>>()
  for (const { col, row } of cells) {
    let cols = rows.get(row)
    if (!cols) rows.set(row, (cols = new Set()))
    cols.add(col)
  }
  const out: CellRun[] = []
  for (const row of [...rows.keys()].sort((a, b) => a - b)) {
    let start = 0
    let length = 0
    for (const col of [...rows.get(row)!].sort((a, b) => a - b)) {
      if (length > 0 && col === start + length) length++
      else {
        if (length > 0) out.push([row, start, length])
        start = col
        length = 1
      }
    }
    if (length > 0) out.push([row, start, length])
  }
  return out
}

export function scatterArea(runs: readonly CellRun[], shapes: readonly (readonly ShapePoint[])[], cell: number = TILE): ScatterArea {
  const rows = new Map<number, [number, number][]>()
  let box: ScatterArea['box'] = null
  const add = (left: number, top: number, right: number, bottom: number) => {
    box = box ? { left: Math.min(box.left, left), top: Math.min(box.top, top), right: Math.max(box.right, right), bottom: Math.max(box.bottom, bottom) } : { left, top, right, bottom }
  }
  for (const [row, col, length] of runs) {
    const list = rows.get(row)
    if (list) list.push([col, length])
    else rows.set(row, [[col, length]])
    add(col * cell, row * cell, (col + length) * cell, (row + 1) * cell)
  }
  const usable = shapes.filter((s) => s.length > 2)
  for (const s of usable) for (const p of s) add(p.x, p.y, p.x, p.y)
  return { cell, rows, shapes: usable, box }
}

const painted = (area: ScatterArea, col: number, row: number): boolean => area.rows.get(row)?.some(([c, n]) => col >= c && col < c + n) ?? false

/** Whether a point (map pixels) lies in the area. */
export const inArea = (area: ScatterArea, x: number, y: number): boolean =>
  painted(area, Math.floor(x / area.cell), Math.floor(y / area.cell)) || area.shapes.some((s) => pointInPolygon(x, y, s as ShapePoint[]))

/** Whether at least half of a map tile is painted. */
function tilePainted(area: ScatterArea, col: number, row: number): boolean {
  const per = TILE / area.cell
  let n = 0
  for (let r = 0; r < per; r++) for (let c = 0; c < per; c++) if (painted(area, col * per + c, row * per + r)) n++
  return n * 2 >= per * per
}

/** Whether a map tile is part of the area: half of it painted, or its middle is in a shape. What its ground kind counts for. */
export const tileInArea = (area: ScatterArea, col: number, row: number): boolean =>
  tilePainted(area, col, row) || (area.shapes.length > 0 && area.shapes.some((s) => pointInPolygon((col + 0.5) * TILE, (row + 0.5) * TILE, s as ShapePoint[])))

/** 0..1 from whole numbers, well mixed: neighbouring places have nothing in common. */
export function chance(seed: number, i: number, j: number, salt: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 0x7f4a, 0xc2b2ae35) ^ Math.imul(j + 0x3c6e, 0x27d4eb2f) ^ Math.imul(salt + 1, 0x165667b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

/** The kind `roll` (0..1) falls on, by the weights; -1 when none has any. */
export function pickPlant(plants: readonly Pick<ScatterPlant, 'weight'>[], roll: number): number {
  let sum = 0
  for (const p of plants) sum += p.weight
  if (!(sum > 0)) return -1
  let left = roll * sum
  for (let k = 0; k < plants.length; k++) {
    left -= plants[k].weight
    if (left < 0) return k
  }
  return plants.findLastIndex((p) => p.weight > 0)
}

/** The first spot of a row or column: the middle of a tile (its bottom, down) when the spots are a tile or more apart. */
const firstX = (step: number) => Math.min(step, TILE) / 2
const firstY = (step: number) => Math.min(step, TILE)

/** A bigger map gets no more than this many plants from one node: the spots of a too dense one are thinned out evenly. */
export const PLANTS_LIMIT = 400_000

/** How many of its spots a recipe fills, 0..1: its density, less when the area is too big for that many. */
export function filledShare(recipe: Pick<ScatterRecipe, 'density' | 'spacingX' | 'spacingY'>, area: ScatterArea): number {
  let cells = 0
  for (const runs of area.rows.values()) for (const [, n] of runs) cells += n
  let pixels = cells * area.cell * area.cell
  for (const s of area.shapes) pixels += Math.abs(s.reduce((sum, p, i) => sum + p.x * s[(i + 1) % s.length].y - s[(i + 1) % s.length].x * p.y, 0)) / 2
  const spots = pixels / (recipe.spacingX * recipe.spacingY)
  return recipe.density * Math.min(1, PLANTS_LIMIT / Math.max(1, spots * recipe.density))
}

/**
 * The plants whose foot is in `top < y <= bottom` (map pixels), from the back to the front. Put together, the bands of a map give
 * each plant exactly once.
 */
export function plantsBetween(recipe: ScatterRecipe, area: ScatterArea, top: number, bottom: number, share = filledShare(recipe, area)): Plant[] {
  const { box } = area
  const out: Plant[] = []
  if (!box || recipe.plants.length === 0 || share <= 0) return out
  const { spacingX: sx, spacingY: sy, seed } = recipe
  const loose = recipe.layout === 'random' ? recipe.jitter : 0
  const from = Math.max(top, box.top)
  const to = Math.min(bottom, box.bottom)
  if (from >= to) return out
  const reachX = loose * sx * 0.5
  const reachY = loose * sy * 0.5
  // One spot more on every side than the middle of the numbers says: rounding to whole pixels moves a plant by up to a half.
  const j0 = Math.floor((from - firstY(sy) - reachY) / sy) - 1
  const j1 = Math.ceil((to - firstY(sy) + reachY) / sy) + 1
  const i0 = Math.floor((box.left - firstX(sx) - reachX - sx / 2) / sx) - 1
  const i1 = Math.ceil((box.right - firstX(sx) + reachX) / sx) + 1
  for (let j = j0; j <= j1; j++) {
    const shift = recipe.layout !== 'aligned' && j % 2 !== 0 ? sx / 2 : 0
    for (let i = i0; i <= i1; i++) {
      if (share < 1 && chance(seed, i, j, 0) >= share) continue
      const x = Math.round(firstX(sx) + i * sx + shift + (loose ? (chance(seed, i, j, 1) * 2 - 1) * reachX : 0))
      const y = Math.round(firstY(sy) + j * sy + (loose ? (chance(seed, i, j, 2) * 2 - 1) * reachY : 0))
      // (a foot on the lower edge of a tile stands on that tile, like a character's)
      if (y <= top || y > bottom || !inArea(area, x, y - 0.5)) continue
      const kind = pickPlant(recipe.plants, chance(seed, i, j, 3))
      if (kind < 0) continue
      const { scaleMin, scaleMax } = recipe.plants[kind]
      out.push({
        x,
        y,
        kind,
        scale: scaleMin === scaleMax ? scaleMin : scaleMin + (scaleMax - scaleMin) * chance(seed, i, j, 4),
        flip: recipe.flip && chance(seed, i, j, 5) < 0.5,
        phase: chance(seed, i, j, 6),
      })
    }
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x)
}

/** Every plant of an area, from the back to the front. */
export const allPlants = (recipe: ScatterRecipe, area: ScatterArea): Plant[] => (area.box ? plantsBetween(recipe, area, area.box.top, area.box.bottom) : [])

/** The boxes the solid plants block, as closed shapes in map pixels (the export puts them into the map's collision). */
export function solidBoxes(recipe: ScatterRecipe, area: ScatterArea): ShapePoint[][] {
  if (!recipe.plants.some((p) => p.solid && p.weight > 0)) return []
  return allPlants(recipe, area).flatMap((p) => {
    const box = recipe.plants[p.kind].solid
    if (!box) return []
    const w = (box.width * p.scale) / 2
    const h = box.height * p.scale
    return [[{ x: p.x - w, y: p.y - h }, { x: p.x + w, y: p.y - h }, { x: p.x + w, y: p.y }, { x: p.x - w, y: p.y }]]
  })
}
