// The tileset Outside/garden16 (Tile Valley, scripts/demos/tiles.mjs), drawn here: 16 px art with a 1 px margin and separation, with
// big tiles, alternatives (flipped, turned, tinted), probabilities, animations, collision, custom data, texture origins and z.

import path from 'node:path'
import zlib from 'node:zlib'
import { encodePng } from '../../../shared/pngEncode.ts'
import { cleanTilesetMeta } from '../../../shared/tileset.ts'
import { PROJECT, json } from '../kit.mjs'

export const GARDEN = 'garden16.png'

// ── the picture: 8 x 8 tiles of 16 px, a 1 px margin and a 1 px separation ─────────────────────

const TS = 16
const STEP = TS + 1
const N = 8
const IMG = 1 + N * STEP
const pixels = new Uint8Array(IMG * IMG * 4)
const hex = (h, a = 255) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a]
function hash(x, y, salt = 0) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** Draws the atlas rectangle of the `w` x `h` tile at `tx, ty` (separations inside a big tile included): `fn(x, y, W, H)` -> colour or null. */
function draw(tx, ty, fn, w = 1, h = 1) {
  const W = w * TS + (w - 1)
  const H = h * TS + (h - 1)
  const ox = 1 + tx * STEP
  const oy = 1 + ty * STEP
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = fn(x, y, W, H)
      if (c) pixels.set(c, ((oy + y) * IMG + ox + x) * 4)
    }
  }
}
const pick = (v, list) => hex(list[Math.min(list.length - 1, Math.floor(v * list.length))])
const grassAt = (x, y) => pick(hash(x, y, 1), ['#4f9a43', '#5aa84c', '#5aa84c', '#5aa84c', '#64b455', '#5aa84c'])

// row 0: grass, grass with flowers, sand, planks, the pond (4 frames)
draw(0, 0, grassAt)
draw(1, 0, (x, y) => ([[4, 4], [11, 9], [6, 12]].some(([a, b]) => x === a && y === b) ? hex('#f4e04d') : [[4, 3], [3, 4], [5, 4], [4, 5], [11, 8], [10, 9], [12, 9], [11, 10]].some(([a, b]) => x === a && y === b) ? hex('#f7f7f2') : grassAt(x, y)))
draw(2, 0, (x, y) => pick(hash(x, y, 2), ['#c9a96b', '#d8b97a', '#d8b97a', '#e3c88d']))
draw(3, 0, (x, y) => (y % 4 === 3 ? hex('#6b4426') : x === (y < 8 ? 5 : 11) && y % 4 !== 3 ? hex('#7a4f2c') : pick(hash(x, y, 3), ['#9a6638', '#a8723f', '#a8723f'])))
for (let f = 0; f < 4; f++) {
  draw(4 + f, 0, (x, y) => {
    const wave = (x + y * 2 + f * 4) % 16
    return wave < 2 ? hex('#9fd0f2') : wave < 3 ? hex('#6aaee6') : hex(hash(x, y, 4) < 0.1 ? '#3478bd' : '#3c86cc')
  })
}
// row 1: fence rail, fence corner, white flower, torch (3 frames), rock, stump
// Rails on rows 5-6 and 9-10, posts at the ends: the same under a flip, so flipped and turned copies line up.
const RAIL = [5, 6, 9, 10]
const railShade = (a) => hex(a === 5 || a === 9 ? '#a06a3c' : '#6e4526')
draw(0, 1, (x, y) => ((x <= 2 || x >= 13) && y >= 3 && y <= 12 ? hex(x === 0 || x === 13 ? '#5c3b20' : '#8a5a32') : RAIL.includes(y) ? railShade(y) : null))
// a corner: a post in the middle, a rail to the right and one down
draw(1, 1, (x, y) => {
  if (x >= 4 && x <= 11 && y >= 3 && y <= 12) return hex(x === 4 ? '#5c3b20' : '#8a5a32')
  if (RAIL.includes(y) && x >= 12) return railShade(y)
  if (RAIL.includes(x) && y >= 13) return railShade(x)
  return null
})
draw(2, 1, (x, y) => {
  if (x === 8 && y >= 8) return hex('#3d7a35')
  if (y === 11 && (x === 9 || x === 10)) return hex('#3d7a35')
  const d = (x - 8) ** 2 + (y - 6) ** 2
  if (d <= 2) return hex('#f2c94c')
  if (d <= 13) return hex(hash(x, y, 5) < 0.2 ? '#d9d9d9' : '#ffffff')
  return null
})
for (let f = 0; f < 3; f++) {
  draw(3 + f, 1, (x, y) => {
    if (x >= 7 && x < 9 && y >= 8) return hex(x === 7 ? '#5c3b20' : '#7a4f2c')
    const top = [2, 1, 3][f]
    const lean = [0, 1, -1][f]
    const fx = x - 8 - lean * (8 - y) * 0.2
    if (y >= top && y < 9 && Math.abs(fx) <= (y - top) * 0.45 + 0.5) return hex(Math.abs(fx) < (y - top) * 0.2 ? '#fff3a0' : y > 6 ? '#f08a24' : '#f7c236')
    return null
  })
}
draw(6, 1, (x, y) => {
  const d = ((x - 7.5) / 6.5) ** 2 + ((y - 9.5) / 5) ** 2
  return d <= 1 ? hex(d > 0.7 ? '#5b6068' : x < 7 && y < 9 ? '#b0b5bd' : '#8a8f98') : null
})
draw(7, 1, (x, y) => {
  const d = Math.hypot(x - 7.5, y - 8.5)
  return d <= 6 ? hex(d > 5 ? '#5c3b20' : Math.floor(d) % 2 ? '#b98a52' : '#d4a86a') : null
})
// rows 2-3: two 2 x 2 trees; rows 2-4: a 3 x 3 house
draw(0, 2, (x, y, W, H) => {
  if (x >= 13 && x < 20 && y >= 22) return hex(x < 15 ? '#5c3b20' : '#7a4f2c')
  const d = ((x - 16) / 15) ** 2 + ((y - 12) / 12) ** 2
  if (d <= 1) return hex(d > 0.8 ? '#2f6b2a' : hash(x >> 1, y >> 1, 6) < 0.25 ? '#4f9a43' : x + y < 22 ? '#6cbc5a' : '#3e8236')
  if (y >= H - 3 && Math.abs(x - 16) < 10) return hex('#000000', 60)
  return null
}, 2, 2)
draw(2, 2, (x, y, W, H) => {
  if (x >= 14 && x < 19 && y >= 26) return hex('#5c3b20')
  const tier = Math.floor(y / 9)
  const half = (y % 9) * 1.4 + 3 + tier * 1.5
  if (y < 27 && Math.abs(x - 16) <= half) return hex(Math.abs(x - 16) > half - 1.5 ? '#1f4d24' : x < 16 ? '#3e8a43' : '#2f6b33')
  if (y >= H - 3 && Math.abs(x - 16) < 9) return hex('#000000', 60)
  return null
}, 2, 2)
draw(4, 2, (x, y, W, H) => {
  const roof = 22
  if (y < roof) {
    const half = 6 + y * 1.1
    if (Math.abs(x - W / 2) > half) return null
    return hex(y % 4 === 3 ? '#8c2f2a' : (x + (y >> 2)) % 6 === 0 ? '#a8423a' : '#c4524a')
  }
  if (x < 3 || x >= W - 3) return null
  if (x >= 21 && x < 29 && y >= H - 14) return hex(x === 21 || x === 28 || y === H - 14 ? '#4a2e18' : x === 26 && y === H - 7 ? '#f2c94c' : '#7a4f2c')
  if ((x >= 7 && x < 15 || x >= 35 && x < 43) && y >= roof + 5 && y < roof + 13) return hex(x === 7 || x === 14 || x === 35 || x === 42 || y === roof + 5 || y === roof + 12 ? '#4a2e18' : x === 11 || x === 39 || y === roof + 9 ? '#4a2e18' : '#9fd0f2')
  return hex(y === roof ? '#6b4426' : (y - roof) % 5 === 4 ? '#d9c39a' : '#ead6ad')
}, 3, 3)
// row 4: a tuft, pebbles, a mushroom, a bush (raised by its texture origin)
draw(0, 4, (x, y) => ([3, 6, 8, 11, 13].some((c) => Math.abs(x - c) <= (y > 10 ? 1 : 0) && y > 6 + (c % 3)) ? hex(x % 2 ? '#2f7a34' : '#4c9e48') : null))
draw(1, 4, (x, y) => ([[4, 10], [9, 6], [12, 12], [6, 13]].some(([a, b]) => (x - a) ** 2 + (y - b) ** 2 <= 2) ? hex(hash(x, y, 9) < 0.5 ? '#9aa0a8' : '#7b8088') : null))
draw(2, 4, (x, y) => {
  if (x >= 7 && x < 10 && y >= 9 && y < 14) return hex('#efe7d2')
  const d = ((x - 8) / 6) ** 2 + ((y - 8) / 4) ** 2
  return d <= 1 && y < 10 ? hex(hash(x, y, 10) < 0.15 ? '#fbeff0' : '#d63c3c') : null
})
draw(3, 4, (x, y) => {
  const d = ((x - 7.5) / 7.5) ** 2 + ((y - 9) / 7) ** 2
  return d <= 1 ? hex(d > 0.75 ? '#245a28' : (x * 3 + y * 5) % 7 === 0 ? '#d63c3c' : '#3e8a43') : null
})
// row 5: an arrow on a plate, to see the eight ways an alternative can flip and turn it
draw(0, 5, (x, y) => {
  if (x === 0 || y === 0 || x === 15 || y === 15) return hex('#5b6068')
  const arrow = (y >= 6 && y <= 9 && x >= 3 && x <= 9) || (x >= 9 && x <= 13 && Math.abs(y - 7.5) <= 13 - x)
  if (arrow) return hex('#d63c3c')
  if (x <= 3 && y <= 3) return hex('#f2c94c') // a mark in one corner: shows the mirror images apart from the turns
  return hex('#e8e2d0')
})

const png = Buffer.from(encodePng(IMG, IMG, pixels, (d) => zlib.deflateSync(d, { level: 9 })))

// ── the tiles' data ─────────────────────────────────────────────────────────────────────────────

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]
const octagon = (cx, cy, r) => Array.from({ length: 8 }, (_, i) => ({ x: Math.round(cx + r * Math.cos((i * Math.PI) / 4 + Math.PI / 8)), y: Math.round(cy + r * Math.sin((i * Math.PI) / 4 + Math.PI / 8)) }))
const ARROW_ALTS = [
  { id: 1, flipH: true },
  { id: 2, flipV: true },
  { id: 3, transpose: true },
  { id: 4, transpose: true, flipH: true },
  { id: 5, transpose: true, flipV: true },
  { id: 6, flipH: true, flipV: true },
  { id: 7, transpose: true, flipH: true, flipV: true },
]
const META = cleanTilesetMeta({
  atlas: { tileSize: { w: TS, h: TS }, margin: { x: 1, y: 1 }, separation: { x: 1, y: 1 } },
  tiles: {
    '0,0': { data: { ground: 'grass' } },
    '1,0': { data: { ground: 'grass' }, probability: 0.25 },
    '2,0': { data: { ground: 'sand', slow: true } },
    '3,0': { data: { ground: 'wood' } },
    '4,0': { animation: { frames: 4, columns: 0, fps: 3, mode: 'loop' }, collision: 'full', data: { ground: 'water' } },
    // the rail's collision is a strip across the middle; turned alternatives turn it too
    '0,1': { collision: { polygons: [box(0, 10, 32, 22)] }, alternatives: [{ id: 1, transpose: true, flipH: true }] },
    '1,1': { collision: { polygons: [box(8, 8, 32, 24), box(10, 24, 22, 32)] }, alternatives: [{ id: 1, flipH: true }, { id: 2, flipV: true }, { id: 3, flipH: true, flipV: true }] },
    '2,1': { alternatives: [{ id: 1, modulate: '#ff5a6e' }, { id: 2, modulate: '#6aa8ff' }, { id: 3, modulate: '#ffd84a' }] },
    '3,1': { animation: { frames: 3, columns: 0, fps: 6, mode: 'random' } },
    '6,1': { collision: 'full' },
    '7,1': { collision: { polygons: [octagon(16, 17, 12)] } },
    // a tree is drawn from the cell it is painted on up; it blocks at its trunk only
    '0,2': { size: { w: 2, h: 2 }, collision: { polygons: [box(26, 46, 40, 62)] } },
    '2,2': { size: { w: 2, h: 2 }, collision: { polygons: [box(26, 50, 38, 64)] } },
    '4,2': { size: { w: 3, h: 3 }, collision: { polygons: [box(6, 44, 90, 96)] } },
    '0,4': { probability: 0.5 },
    '1,4': { probability: 0.3 },
    '2,4': { probability: 0.2 },
    '3,4': { origin: { x: 0, y: -8 }, z: 1, collision: 'full' },
    '0,5': { alternatives: ARROW_ALTS },
  },
})

/** The picture and its metadata, written only when missing. */
export const gardenFiles = [
  [path.join(PROJECT, 'tilesets', 'Outside', GARDEN), png, { once: true }],
  [path.join(PROJECT, 'tilesets', 'Outside', 'garden16.json'), json({ name: 'garden16', ...META }), { once: true }],
]
