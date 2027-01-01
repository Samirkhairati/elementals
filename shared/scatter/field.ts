// The plants of one Scatter node, ready to be drawn (docs/scatter.md "How it is drawn"). They are sorted into **strips**, narrow
// bands of the ground, because characters stand between them: a strip is drawn before or after a character as a whole. Strips are
// worked out in blocks of a few rows of tiles, the first time one of them comes into view. Pure.

import type { AtlasPlace } from './atlas.ts'
import { filledShare, plantsBetween, type Plant, type ScatterArea } from './place.ts'
import type { ScatterRecipe } from './recipe.ts'

const TILE = 32
/** How much ground a strip covers, and how many are worked out together. */
export const STRIP_HEIGHT = 8
export const STRIPS_PER_BLOCK = 32
const BLOCK_HEIGHT = STRIP_HEIGHT * STRIPS_PER_BLOCK

/** Bytes per corner: foot 2 x f32, size 2 x f32, part of the texture 4 x u16, corner / own number / still part 4 x u8. */
export const CORNER_BYTES = 28

export interface PlantBlock {
  plants: readonly Plant[]
  /** `starts[k]` = the first plant of the block's strip `k`; one more at the end = how many there are. */
  starts: Uint32Array
}

/** The strip a foot stands on, and how much ground it covers: `top < y <= bottom`. */
export const stripAt = (y: number): number => Math.ceil(y / STRIP_HEIGHT) - 1
export const stripBottom = (strip: number): number => (strip + 1) * STRIP_HEIGHT
export const blockOf = (strip: number): number => Math.floor(strip / STRIPS_PER_BLOCK)

/**
 * Where a strip stands among the characters: a character is behind it from this y up. `cover` puts plants of the tile a character
 * stands on in front of its legs. (Half a pixel less than its feet: a character on the same line is in front.)
 */
export const stripStands = (strip: number, cover: number): number => stripBottom(strip) - 0.5 + cover * TILE

export class ScatterField {
  readonly recipe: ScatterRecipe
  readonly area: ScatterArea
  /** Its first and last strip (none when `last < first`). */
  readonly first: number
  readonly last: number
  /** How far a plant may reach from its foot when it stands upright. */
  readonly reach: { side: number; up: number }
  private readonly blocks = new Map<number, PlantBlock>()
  private readonly share: number

  /** `sizes`: the size of each plant's picture at scale 1, map pixels (null = missing, it is not drawn). */
  constructor(recipe: ScatterRecipe, area: ScatterArea, sizes: readonly ({ w: number; h: number } | null)[]) {
    this.recipe = recipe
    this.area = area
    this.share = filledShare(recipe, area)
    this.first = area.box ? stripAt(area.box.top) + 1 : 0
    this.last = area.box && recipe.plants.length > 0 ? stripAt(area.box.bottom) : -1
    let side = 0
    let up = 0
    recipe.plants.forEach((p, k) => {
      const size = sizes[k]
      if (!size) return
      side = Math.max(side, (size.w * p.scaleMax) / 2)
      up = Math.max(up, size.h * p.scaleMax)
    })
    this.reach = { side, up }
  }

  /** The strips that may show in a view, map pixels (`last < first` = none). */
  stripsIn(view: { x: number; y: number; width: number; height: number }): { first: number; last: number } {
    const { box } = this.area
    const bent = this.reach.side + this.reach.up
    if (!box || view.x > box.right + bent || view.x + view.width < box.left - bent) return { first: 0, last: -1 }
    return { first: Math.max(this.first, stripAt(view.y)), last: Math.min(this.last, stripAt(view.y + view.height + this.reach.up) + 1) }
  }

  /** The box a strip covers with everything that stands on it. */
  stripBox(strip: number): { left: number; top: number; right: number; bottom: number } {
    const box = this.area.box ?? { left: 0, right: 0 }
    return { left: box.left - this.reach.side, right: box.right + this.reach.side, top: stripBottom(strip) - STRIP_HEIGHT - this.reach.up, bottom: stripBottom(strip) }
  }

  /** Whether a block is worked out already. */
  known(index: number): boolean {
    return this.blocks.has(index)
  }

  /**
   * Takes over the blocks of the field this one was a moment ago (somebody paints) in which nothing changed, and says which those
   * are, so a stroke only works out what it touched.
   */
  adopt(before: ScatterField): Set<number> {
    const same = new Set<number>()
    if (before.recipe !== this.recipe || before.share !== this.share || before.area.cell !== this.area.cell || before.area.shapes.length > 0 || this.area.shapes.length > 0) return same
    for (const [index, block] of before.blocks) {
      const top = (index * BLOCK_HEIGHT) / this.area.cell
      const rows = Array.from({ length: BLOCK_HEIGHT / this.area.cell }, (_, i) => top + i)
      if (!rows.every((row) => sameRuns(before.area.rows.get(row), this.area.rows.get(row)))) continue
      this.blocks.set(index, block)
      same.add(index)
    }
    return same
  }

  /** The plants of a block, worked out once. */
  block(index: number): PlantBlock {
    let block = this.blocks.get(index)
    if (!block) {
      const top = index * BLOCK_HEIGHT
      const plants = plantsBetween(this.recipe, this.area, top, top + BLOCK_HEIGHT, this.share)
      const starts = new Uint32Array(STRIPS_PER_BLOCK + 1)
      const firstStrip = index * STRIPS_PER_BLOCK
      let at = 0
      for (let k = 0; k < STRIPS_PER_BLOCK; k++) {
        starts[k] = at
        while (at < plants.length && stripAt(plants[at].y) === firstStrip + k) at++
      }
      starts[STRIPS_PER_BLOCK] = at
      this.blocks.set(index, (block = { plants, starts }))
    }
    return block
  }

  /** The plants of the strips `first`..`last`. */
  *plantsOn(first: number, last: number): Generator<Plant> {
    for (let b = blockOf(Math.max(first, this.first)); b <= blockOf(Math.min(last, this.last)); b++) {
      const { plants, starts } = this.block(b)
      const from = starts[Math.max(0, first - b * STRIPS_PER_BLOCK)]
      const to = starts[Math.min(STRIPS_PER_BLOCK, last - b * STRIPS_PER_BLOCK + 1)]
      for (let i = from; i < to; i++) yield plants[i]
    }
  }
}

type Runs = ReturnType<ScatterArea['rows']['get']>
const sameRuns = (a: Runs, b: Runs): boolean => a === b || (!!a && !!b && a.length === b.length && a.every(([start, n], i) => start === b[i][0] && n === b[i][1]))

/**
 * Four corners per plant for the graphics card, in the order given. `places`: each kind's part of the texture (a texel is a map
 * pixel at scale 1). A plant whose picture is missing gets no size.
 */
export function plantCorners(plants: readonly Plant[], recipe: ScatterRecipe, places: readonly (AtlasPlace | null)[]): ArrayBuffer {
  const data = new ArrayBuffer(plants.length * 4 * CORNER_BYTES)
  const f32 = new Float32Array(data)
  const u16 = new Uint16Array(data)
  const u8 = new Uint8Array(data)
  let at = 0
  for (const p of plants) {
    const place = places[p.kind]
    const still = Math.round((recipe.plants[p.kind]?.still ?? 0) * 255)
    const phase = Math.min(255, Math.floor(p.phase * 256))
    for (let corner = 0; corner < 4; corner++) {
      const f = at / 4
      f32[f] = p.x
      f32[f + 1] = p.y
      f32[f + 2] = place ? (p.flip ? -1 : 1) * place.w * p.scale : 0
      f32[f + 3] = place ? place.h * p.scale : 0
      const u = at / 2 + 8
      if (place) {
        u16[u] = place.x
        u16[u + 1] = place.y
        u16[u + 2] = place.w
        u16[u + 3] = place.h
      }
      const b = at + 24
      u8[b] = corner % 2 === 0 ? 0 : 255
      u8[b + 1] = corner < 2 ? 0 : 255
      u8[b + 2] = phase
      u8[b + 3] = still
      at += CORNER_BYTES
    }
  }
  return data
}
