// Dirt path: a 16 px overlay (half the map's grid) for finer trails, painted on a TileMap of 16 px cells.
// A line one cell wide is a 12 px footpath, two cells a cart track. Same template and neighbour rules as the 32 px sets.
// node <this file> [--force]
import { TEMPLATE, hash, hex, isFull, newImage, shapeMask, writeTileset } from '../lib.mjs'

const T = 16
const C = { core: '#d9b27c', light: '#e0bc89', grain: '#cda571', dark: '#c79c66', rim: '#a97b4b', rimLow: '#8f6540', shade: '#3f3a22', stone: '#efdcb6', stoneDk: '#a98357' }
const ragged = (salt) => Array.from({ length: T }, (_, i) => (hash(i >> 1, salt, 5) > 0.62 ? 1 : 0))
const WOB_H = ragged(3)
const WOB_V = ragged(8)

const paint = (img, x, y, c) => { img[y][x] = hex(c) }
const pebble = (img, x, y) => { paint(img, x, y, C.stone); paint(img, x + 1, y, C.stone); paint(img, x, y + 1, C.stoneDk); paint(img, x + 1, y + 1, C.stoneDk) }
/** A few loose grains, placed by `salt`, clear of the edges. */
const grains = (img, salt, n) => {
  for (let i = 0; i < n; i++) {
    const x = 2 + Math.floor(hash(i, salt, 1) * 11), y = 2 + Math.floor(hash(i, salt, 2) * 11)
    paint(img, x, y, i % 3 === 0 ? C.light : C.grain)
    if (i % 2 === 0) paint(img, x + 1, y, i % 3 === 0 ? C.light : C.grain)
  }
}
/** The detail lives in whole tiles picked at random: a 16 px texture on every tile would show its repeat. */
const VARIANTS = [
  { weight: 5, draw: (img) => grains(img, 11, 4) },
  { weight: 5, draw: (img) => grains(img, 29, 5) },
  { weight: 4, draw: (img) => grains(img, 47, 6) },
  { weight: 1, draw: (img) => { pebble(img, 5, 6); paint(img, 10, 10, C.stoneDk) } },
  { weight: 1, draw: (img) => { for (let x = 4; x < 11; x++) paint(img, x, 9 + (x % 3 === 0 ? 1 : 0), C.dark) } },
  { weight: 0.7, draw: (img) => { pebble(img, 9, 4); pebble(img, 4, 10) } },
]

function draw(bits) {
  const inside = shapeMask(bits, { side: 2, north: 2, south: 3, round: 4, wobH: WOB_H, wobV: WOB_V, size: T })
  const img = newImage(T, T)
  const near = (x, y, want) => [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([dx, dy]) => inside(x + dx, y + dy) === want)
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    if (inside(x, y)) {
      // sunk into the ground: the top edge is in shade, the bottom one catches light
      const c = !inside(x, y - 1) ? C.rimLow : near(x, y, false) ? C.rim : !inside(x, y - 2) ? C.dark : C.core
      img[y][x] = hex(c)
    } else if (near(x, y, true)) img[y][x] = hex(C.shade, 60)
  }
  return img
}

const tiles = TEMPLATE.map(({ x, y, bits }) => ({ col: x, row: y, bits, img: draw(bits), weight: isFull(bits) ? 6 : 1 }))
const full = TEMPLATE.find((t) => isFull(t.bits)).bits
VARIANTS.forEach((v, i) => {
  const img = draw(full)
  v.draw(img)
  tiles.push({ col: i, row: 4, bits: full, img, weight: v.weight })
})
writeTileset({ name: 'dirtpath16', size: T, terrain: { set: 'Dirt Path (16 px)', id: 'path', name: 'Dirt Path', color: '#d9b27c' }, tiles: tiles.map((t) => ({ ...t, data: { data: { ground: 'path' } } })) })
