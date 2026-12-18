// The patterns of an autotile set (docs/autotiles.md "Using it"): every tile the set can ask for, which of the set's tiles
// fit each one, and which are missing, like Tiled's Patterns view. Clicking a pattern and then a tile labels that tile as
// the pattern. Pure.

import { SIDE_BITS, CORNER_BITS, withTile, type AutotileBit, type AutotileSet, type AutotileTile } from '../../../shared/autotile'

/** One tile the set can ask for: its middle and the terrain on each part (a part left out is nothing). */
export interface AutotilePattern {
  /** Stable within the set: the terrains and the parts. */
  key: string
  center?: string
  bits: Partial<Record<AutotileBit, string>>
  /** The set's tiles that fit it: one is enough, more are variants. */
  tiles: AutotileTile[]
}

/** The patterns of one terrain (Sides, Corners and sides) or one pair of terrains (Corners). */
export interface PatternGroup {
  key: string
  /** The terrains it is about, the background first in a Corners set. */
  terrains: string[]
  patterns: AutotilePattern[]
  missing: number
}

const CORNER_SIDES: Record<string, [AutotileBit, AutotileBit]> = { nw: ['n', 'w'], ne: ['n', 'e'], sw: ['s', 'w'], se: ['s', 'e'] }

const keyOf = (center: string | undefined, bits: Partial<Record<AutotileBit, string>>, order: readonly AutotileBit[]) =>
  `${center ?? ''}|${order.map((b) => bits[b] ?? '').join(',')}`

/** Whether a tile of the set fits a pattern of a joined (Sides / Corners and sides) set. */
function fitsJoined(tile: AutotileTile, center: string, bits: Partial<Record<AutotileBit, string>>, corners: boolean): boolean {
  if (tile.center !== center) return false
  for (const b of SIDE_BITS) if ((tile.bits[b] === center) !== (bits[b] === center)) return false
  if (!corners) return true
  for (const c of CORNER_BITS) {
    const [a, b] = CORNER_SIDES[c]
    // A corner only counts where both sides beside it join (the 47-tile rule); elsewhere any label fits.
    if (bits[a] !== center || bits[b] !== center) continue
    if ((tile.bits[c] === center) !== (bits[c] === center)) return false
  }
  return true
}

/** Every pattern of the set, grouped by terrain (or by pair of terrains in a Corners set), with the tiles that fit. */
export function autotilePatterns(set: AutotileSet): PatternGroup[] {
  const groups: PatternGroup[] = []
  const done = (key: string, terrains: string[], patterns: AutotilePattern[]) =>
    groups.push({ key, terrains, patterns, missing: patterns.filter((p) => p.tiles.length === 0).length })

  if (set.mode === 'corners') {
    const [background, ...others] = set.terrains.map((t) => t.id)
    if (!background) return groups
    const fits = (bits: Partial<Record<AutotileBit, string>>) => set.tiles.filter((t) => CORNER_BITS.every((c) => (t.bits[c] ?? null) === (bits[c] ?? null)))
    const pattern = (bits: Partial<Record<AutotileBit, string>>): AutotilePattern => ({ key: keyOf(undefined, bits, CORNER_BITS), bits, tiles: fits(bits) })
    const allBackground = Object.fromEntries(CORNER_BITS.map((c) => [c, background])) as Partial<Record<AutotileBit, string>>
    if (others.length === 0) {
      done(background, [background], [pattern(allBackground)])
      return groups
    }
    others.forEach((other, i) => {
      const patterns: AutotilePattern[] = []
      for (let m = 0; m < 16; m++) {
        // The all-background tile belongs to the first pair only.
        if (m === 0 && i > 0) continue
        const bits = Object.fromEntries(CORNER_BITS.map((c, k) => [c, m & (1 << k) ? other : background])) as Partial<Record<AutotileBit, string>>
        patterns.push(pattern(bits))
      }
      const count = (p: AutotilePattern) => CORNER_BITS.filter((c) => p.bits[c] === other).length
      patterns.sort((a, b) => count(a) - count(b))
      done(`${background}+${other}`, [background, other], patterns)
    })
    return groups
  }

  const corners = set.mode === 'blob'
  const order = corners ? [...SIDE_BITS, ...CORNER_BITS] : SIDE_BITS
  for (const terrain of set.terrains) {
    const seen = new Map<string, AutotilePattern>()
    for (let m = 0; m < (corners ? 256 : 16); m++) {
      const bits: Partial<Record<AutotileBit, string>> = {}
      SIDE_BITS.forEach((b, k) => {
        if (m & (1 << k)) bits[b] = terrain.id
      })
      if (corners)
        CORNER_BITS.forEach((c, k) => {
          const [a, b] = CORNER_SIDES[c]
          if (m & (1 << (4 + k)) && bits[a] && bits[b]) bits[c] = terrain.id
        })
      const key = keyOf(terrain.id, bits, order)
      if (!seen.has(key)) seen.set(key, { key, center: terrain.id, bits, tiles: set.tiles.filter((t) => fitsJoined(t, terrain.id, bits, corners)) })
    }
    const sides = (p: AutotilePattern) => SIDE_BITS.filter((b) => p.bits[b]).length
    const all = [...seen.values()].sort((a, b) => sides(a) - sides(b) || Object.keys(a.bits).length - Object.keys(b.bits).length)
    done(terrain.id, [terrain.id], all)
  }
  return groups
}

/** The set with the tile at (x, y) labelled exactly as the pattern (its weight kept). */
export function applyPattern(set: AutotileSet, x: number, y: number, pattern: Pick<AutotilePattern, 'center' | 'bits'>): AutotileSet {
  const old = set.tiles.find((t) => t.x === x && t.y === y)
  const tile: AutotileTile = { x, y, bits: { ...pattern.bits } }
  if (pattern.center) tile.center = pattern.center
  if (old?.weight !== undefined) tile.weight = old.weight
  return withTile(set, x, y, tile)
}
