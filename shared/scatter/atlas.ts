// All pictures of a recipe on one texture (docs/vegetation.md "How it is drawn"): the plants of one node are drawn in one go
// whatever mix of pictures they are. Where each part goes is worked out here; the game and the editor draw them there. Pure.

export interface AtlasPlace {
  x: number
  y: number
  w: number
  h: number
}

export interface AtlasPlan {
  width: number
  height: number
  /** One per part, in the order given; null for one that has no size (its picture is missing). */
  places: (AtlasPlace | null)[]
}

/** Empty texels around each part. */
const PAD = 1
/** The widest it gets unless one part alone is wider. */
const WIDTH = 1024

/** Shelves of parts, the tall ones first. */
export function planAtlas(parts: readonly ({ w: number; h: number } | null)[]): AtlasPlan {
  const order = parts.map((p, i) => ({ p, i })).filter((e): e is { p: { w: number; h: number }; i: number } => !!e.p && e.p.w > 0 && e.p.h > 0)
  order.sort((a, b) => b.p.h - a.p.h || a.i - b.i)
  const limit = Math.max(WIDTH, ...order.map(({ p }) => p.w + 2 * PAD))
  const places: AtlasPlan['places'] = parts.map(() => null)
  let x = PAD
  let y = PAD
  let shelf = 0
  let width = 0
  for (const { p, i } of order) {
    if (x + p.w + PAD > limit) {
      x = PAD
      y += shelf + PAD
      shelf = 0
    }
    places[i] = { x, y, w: p.w, h: p.h }
    x += p.w + PAD
    shelf = Math.max(shelf, p.h)
    width = Math.max(width, x)
  }
  return { width: Math.max(1, width), height: Math.max(1, y + shelf + PAD), places }
}
