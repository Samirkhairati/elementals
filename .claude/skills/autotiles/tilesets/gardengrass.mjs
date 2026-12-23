// Garden grass: a plot with a dark hanging fringe and its shade, transparent outside, to lay over a path (cobblepath) or
// any ground. Row 4: variants of the middle,
// row 5: of the straight edges. node <this file> [--force]
import { TEMPLATE, isFull, shapeMask, writeTileset } from '../lib.mjs'
import { GRASS_VARIANTS, WOB_H, WOB_V, drawGarden, grassTexture } from '../parts/garden.mjs'

const MARGINS = { side: 4, north: 4, south: 8, round: 11, wobH: WOB_H, wobV: WOB_V }
const draw = (bits, seed = 0) => drawGarden(shapeMask(bits, MARGINS), { grass: grassTexture(seed) })
const full = TEMPLATE.find((t) => isFull(t.bits)).bits
const EDGES = [['e', 'se', 's', 'sw', 'w'], ['n', 'ne', 'e', 'w', 'nw'], ['n', 'ne', 'e', 'se', 's'], ['n', 's', 'sw', 'w', 'nw']]
writeTileset({
  name: 'gardengrass',
  terrain: { set: 'Garden Grass', id: 'garden', name: 'Garden Grass', color: '#7b782a' },
  tiles: [
    ...TEMPLATE.map(({ x, y, bits }) => ({ col: x, row: y, bits, img: draw(bits), weight: 1 })),
    // the straight edges again, their grass grown differently
    ...EDGES.flatMap((bits, e) => [3, 6].map((seed, i) => ({ col: e * 2 + i, row: 5, bits, img: draw(bits, seed), weight: 1 }))),
    ...Array.from({ length: GRASS_VARIANTS - 1 }, (_, i) => ({ col: i, row: 4, bits: full, img: draw(full, i + 1), weight: 1 })),
  ],
})
