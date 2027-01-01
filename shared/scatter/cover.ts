// How much of somebody standing among plants they hide (docs/vegetation.md "Shadows"): a character in tall grass throws only the
// shadow of what stands out of it.
import type { AtlasPlace } from './atlas.ts'
import { TILE, inArea, type ScatterArea } from './place.ts'
import type { ScatterRecipe } from './recipe.ts'

/** Blades and leaves end at different heights: this much of a picture's height is closed. */
const CLOSED = 0.8

/**
 * Up to how many pixels above the feet a field hides who stands in it. Worked out from the recipe and not from the plants around, so it
 * does not flicker at every step. Trees (what blocks or throws a shadow of its own) hide nobody's feet.
 */
export function coverHeight({ plants, spacingX, spacingY, density, contact }: ScatterRecipe, places: readonly (AtlasPlace | null)[]): number {
  if (!contact.among) return 0
  let [all, low, width, height] = [0, 0, 0, 0]
  plants.forEach((p, i) => {
    const at = places[i]
    all += p.weight
    if (!at || p.solid || p.shadow !== 'none') return
    const scale = (p.scaleMin + p.scaleMax) / 2
    low += p.weight
    width += p.weight * at.w * scale
    height += p.weight * at.h * scale
  })
  if (low <= 0) return 0
  // The next row in front stands half a step away on average; `cover` brings in the rows on the character's own tile.
  const up = (height / low) * CLOSED - spacingY / 2 + contact.cover * TILE
  // With gaps between the plants the legs show through them.
  const closed = density * (low / all) * Math.min(1, width / low / spacingX)
  return Math.max(0, up * closed)
}

const AROUND = [-8, 0, 8].flatMap((dx) => [-6, 0, 6].map((dy) => [dx, dy] as const))

/** How far somebody at (x, y) stands in the area, 0..1: at its edge only partly, so nothing jumps on the way in. */
export const standsIn = (area: ScatterArea, x: number, y: number): number => AROUND.filter(([dx, dy]) => inArea(area, x + dx, y + dy - 0.5)).length / AROUND.length
