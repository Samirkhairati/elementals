// Cobbled garden path: painted over grass, it draws the grass's hanging fringe, tips and shade along its own edges, the
// same as a gardengrass plot laid on cobbles. Row 4: variants of the middle. node <this file> [--force]
import { TEMPLATE, isFull, shapeMask, writeTileset } from '../lib.mjs'
import { WOB_H, WOB_V, cobbleTexture, drawGarden } from '../parts/garden.mjs'

const MARGINS = { side: 4, north: 10, south: 4, round: 9, wobH: WOB_H, wobV: WOB_V }
const draw = (bits, seed = 0) => { const path = shapeMask(bits, MARGINS); return drawGarden((x, y) => !path(x, y), { ground: cobbleTexture(seed) }) }
const full = TEMPLATE.find((t) => isFull(t.bits)).bits
writeTileset({
  name: 'cobblepath',
  terrain: { set: 'Cobble Path', id: 'cobble', name: 'Cobble Path', color: '#dfa974' },
  tiles: [
    ...TEMPLATE.map(({ x, y, bits }) => ({ col: x, row: y, bits, img: draw(bits), weight: 1 })),
    // seeds whose moved stones leave the edges of the tile as they are
    ...[33, 42, 9, 40, 48, 49].map((seed, i) => ({ col: i, row: 4, bits: full, img: draw(full, seed), weight: 1 })),
  ],
})
