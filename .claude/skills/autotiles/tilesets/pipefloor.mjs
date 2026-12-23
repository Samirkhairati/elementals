// The pipe walkway's stone floor on its own: a transparent overlay with broken edges, and worn, mossy, cracked and
// patched variants in rows 4 and 5 that the terrain brush mixes in by weight. Its stones line up with pipewall's floor.
// node <this file> [--force]
import { COLS, S, TEMPLATE, hex, isFull, newImage, shapeMask, writeTileset } from '../lib.mjs'
import { FLOOR_VARIANTS, FLOOR as C, light, stoneAt } from '../parts/pipeStone.mjs'

// the edge follows whole and broken stones: steps, not waves
const steps = (runs) => runs.flatMap(([n, v]) => Array(n).fill(v))
const WOB_H = steps([[6, 0], [3, 1], [6, 0], [1, 2], [7, 1], [2, 3], [6, 0], [1, 1]])
const WOB_V = steps([[4, 1], [8, 0], [3, 2], [1, 1], [6, 0], [3, 1], [6, 0], [1, 2]])

function draw(bits) {
  const top = shapeMask(bits, { side: 2, north: 2, south: 6, round: 3, wobH: WOB_H, wobV: WOB_V })
  const img = newImage()
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (top(x, y)) {
      const rim = !top(x - 1, y) || !top(x + 1, y) || !top(x, y - 1)
      img[y][x] = hex(!top(x, y + 1) ? C.seamDk : rim ? C.ink : !top(x, y - 2) || !top(x - 2, y) ? light(x, y) : stoneAt(x, y))
    } else { // the thickness of the stones below a south edge
      const d = [1, 2, 3, 4].find((k) => y - k >= 0 && top(x, y - k))
      if (d) img[y][x] = hex(d === 4 || (x & 15) === 15 ? C.ink : d === 1 ? C.side : C.sideDk)
    }
  }
  return img
}

const full = TEMPLATE.find((t) => isFull(t.bits)).bits
const tiles = TEMPLATE.map(({ x, y, bits }) => ({ col: x, row: y, bits, img: draw(bits), weight: isFull(bits) ? 16 : 1 }))
FLOOR_VARIANTS.forEach((v, i) => {
  const img = draw(full)
  v.draw(img)
  tiles.push({ col: i % COLS, row: 4 + Math.floor(i / COLS), bits: full, img, weight: v.weight })
})
writeTileset({ name: 'pipefloor', terrain: { set: 'Pipe Floor', id: 'stone', name: 'Walkway Stone', color: '#98915d' }, tiles })
