// The checkered stone of the pipe walkway: the wall's floor (pipewall) and the floor set (pipefloor) draw the same one.
import { S, hash, hex } from '../lib.mjs'

export const STONE = { gold: '#98915d', goldLt: '#a09965', green: '#83876a', greenLt: '#8b8f70', seam: '#777a5e' }

/** A few short level strokes, 2 to 4 px long: wear on an otherwise flat colour. Repeats every 32 px. */
export function worn(x, y, k, salt) {
  for (let i = 0; i < 4; i++) {
    const at = (x - i + S) % S
    if (hash(at, y, salt) < k && i < 2 + hash(at, y, salt + 1) * 3) return true
  }
  return false
}
export const isGold = (x, y) => !(((x >> 4) + (y >> 4)) & 1)
/** The colour of the floor at a pixel of a tile: four 16 px stones, lit on top and left, a seam on the right and below. */
export function stoneAt(x, y) {
  if ((x & 15) === 15 || (y & 15) === 15) return STONE.seam
  const lit = (x & 15) === 0 || (y & 15) === 0 || worn(x, y, 0.012, 41)
  return isGold(x, y) ? (lit ? STONE.goldLt : STONE.gold) : lit ? STONE.greenLt : STONE.green
}

/** The floor's colours: its stones, and what lies on them. */
export const FLOOR = {
  ...STONE, seamDk: '#5f6250', crack: '#54564a', ink: '#403b42', side: '#5a5e55', sideDk: '#4a4c4b',
  goldDk: '#878153', greenDk: '#73775d', goldHi: '#b0a873', greenHi: '#9a9e7e',
  moss: '#6d7d4c', mossLt: '#83935a', mossDk: '#596842', earth: '#6b5a4a', earthDk: '#574840', earthLt: '#7e6b55',
  straw: '#b49d58', strawLt: '#d0bb74', strawDk: '#8c7845',
  iron: '#5b6067', ironLt: '#7a8086', ironDk: '#3f4047', pit: '#2f2a33', rust: '#8a6248', slab: '#7c8272', slabLt: '#8b917f', slabDk: '#6a6f63',
}

const C = FLOOR
const at = (img, x, y, c) => { if (x >= 0 && x < S && y >= 0 && y < S && img[y][x]) img[y][x] = hex(c) }
const rect = (img, x0, y0, x1, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) at(img, x, y, c) }
const path = (img, points, c, under) => points.forEach(([x, y]) => { if (under) at(img, x, y + 1, under); at(img, x, y, c) })
export const light = (x, y) => (isGold(x, y) ? C.goldLt : C.greenLt)
const shade = (x, y) => (isGold(x, y) ? C.goldDk : C.greenDk)
/** A crack: [x, y] corners joined pixel by pixel, a lit lip below it. */
function crack(img, corners) {
  const line = []
  for (let i = 0; i + 1 < corners.length; i++) {
    const [ax, ay] = corners[i], [bx, by] = corners[i + 1], n = Math.max(Math.abs(bx - ax), Math.abs(by - ay))
    for (let k = 0; k <= n; k++) line.push([Math.round(ax + ((bx - ax) * k) / n), Math.round(ay + ((by - ay) * k) / n)])
  }
  for (const [x, y] of line) at(img, x + 1, y + 1, light(x, y))
  path(img, line, C.crack)
}
/** One stone (0 or 1 across and down) in other colours: `up` stands proud, else it has sunk. */
function stone(img, i, j, up) {
  const x0 = i * 16, y0 = j * 16, gold = isGold(x0, y0)
  const [hi, mid, lo] = gold ? [C.goldHi, C.goldLt, C.goldDk] : [C.greenHi, C.greenLt, C.greenDk]
  if (up) { rect(img, x0, y0, x0 + 15, y0 + 15, mid); rect(img, x0, y0, x0 + 15, y0 + 1, hi); rect(img, x0, y0, x0 + 1, y0 + 14, hi); rect(img, x0 + 1, y0 + 14, x0 + 15, y0 + 15, lo); rect(img, x0, y0 + 15, x0 + 16, y0 + 16, C.seamDk) }
  else { rect(img, x0, y0, x0 + 15, y0 + 15, lo); rect(img, x0, y0, x0 + 15, y0 + 2, C.seamDk); rect(img, x0, y0, x0 + 1, y0 + 15, C.seamDk); rect(img, x0 + 1, y0 + 14, x0 + 15, y0 + 15, gold ? C.gold : C.green) }
}
/** Moss filling a seam from (x, y), `n` px across or down, spilling over the stones here and there. */
function moss(img, x, y, n, down = false) {
  for (let i = 0; i < n; i++) {
    const end = Math.min(i, n - 1 - i), k = hash((x + i) >> 1, y, 21)
    const up = end < 2 ? 0 : k < 0.35 ? 2 : k < 0.75 ? 1 : 0, low = end < 2 ? 0 : hash((x + i) >> 1, y, 22) < 0.45 ? 1 : 0
    for (let j = -up; j <= low; j++) {
      const c = j === -up && up ? C.mossLt : j === low ? C.mossDk : C.moss
      down ? at(img, x + j, y + i, c) : at(img, x + i, y + j, c)
    }
  }
}
/** Dry grass growing from (x, y). */
function straw(img, x, y, h) {
  for (const [dx, n, lean] of [[-3, h - 3, -2], [-1, h, -1], [0, h - 2, 0], [2, h - 1, 2], [3, h - 4, 1]]) {
    for (let i = 0; i < Math.max(2, n); i++) at(img, x + dx + Math.round((lean * i * i) / (h * h)), y - i, i === 0 ? C.strawDk : i > n - 3 ? C.strawLt : C.straw)
  }
  for (let dx = -3; dx < 5; dx++) at(img, x + dx, y + 1, C.seamDk)
}
function pebble(img, x, y, w) {
  rect(img, x, y, x + w, y + 2, C.slabLt); rect(img, x, y, x + w - 1, y + 1, '#a3a78f'); rect(img, x, y + 2, x + w + 1, y + 3, C.seamDk)
}

/** What a floor tile can carry; each stays off the tile's edges, or keeps to whole stones, so all of them join. */
export const FLOOR_VARIANTS = [
  // worn: a few brighter and darker scuffs
  { weight: 5, draw: (img) => { for (const [x, y, w] of [[4, 5, 4], [21, 9, 3], [9, 22, 3], [24, 26, 4]]) { rect(img, x, y, x + w, y + 1, light(x, y)); rect(img, x + 1, y + 1, x + w + 1, y + 2, shade(x, y)) } } },
  { weight: 2, draw: (img) => stone(img, 1, 0, true) },
  { weight: 2, draw: (img) => stone(img, 0, 1, false) },
  { weight: 1.6, draw: (img) => crack(img, [[4, 3], [7, 7], [6, 10], [11, 14], [13, 20], [11, 25]]) },
  { weight: 1.2, draw: (img) => { crack(img, [[28, 5], [23, 8], [21, 13]]); crack(img, [[23, 8], [19, 6]]); crack(img, [[6, 28], [10, 23], [9, 19]]) } },
  // a stone with a broken corner, the earth showing
  { weight: 1.2, draw: (img) => {
    for (const [j, n] of [8, 7, 7, 5, 4, 4, 2, 1].entries()) { rect(img, 16, 16 + j, 16 + n, 17 + j, j < 1 ? C.earthDk : C.earth); at(img, 16 + n, 16 + j, C.goldHi); at(img, 16 + n - 1, 16 + j, C.earthDk) }
    rect(img, 16, 24, 17, 25, C.goldHi); at(img, 18, 18, C.earthLt); at(img, 19, 18, C.earthLt); at(img, 17, 21, C.earthLt)
    crack(img, [[24, 16], [26, 20], [25, 23]])
  } },
  { weight: 1.4, draw: (img) => { moss(img, 15, 5, 17, true); moss(img, 9, 15, 17) } },
  { weight: 1, draw: (img) => { moss(img, 3, 15, 12); moss(img, 15, 18, 10, true); crack(img, [[21, 4], [24, 9], [28, 11]]) } },
  // a stone gone: earth and rubble in its bed
  { weight: 0.6, draw: (img) => {
    rect(img, 16, 16, 31, 31, C.earth); rect(img, 16, 16, 31, 18, C.earthDk); rect(img, 16, 16, 18, 31, C.earthDk); rect(img, 18, 30, 31, 31, C.earthLt)
    for (const [x, y] of [[21, 21], [27, 20], [24, 28], [19, 26]]) { at(img, x, y, C.earthLt); at(img, x + 1, y, C.earthLt); at(img, x, y + 1, C.earthDk) }
    pebble(img, 24, 23, 4); pebble(img, 20, 27, 3)
  } },
  // a stone split into four small ones
  { weight: 1.2, draw: (img) => {
    for (const [x, y, up] of [[0, 0, 1], [8, 0, 0], [0, 8, 0], [8, 8, 1]]) { rect(img, x, y, x + 7, y + 7, up ? C.goldLt : C.gold); rect(img, x, y, x + 7, y + 1, C.goldHi); rect(img, x, y + 6, x + 7, y + 7, C.goldDk) }
    rect(img, 7, 0, 8, 15, C.seamDk); rect(img, 0, 7, 15, 8, C.seamDk)
  } },
  { weight: 0.9, draw: (img) => straw(img, 14, 17, 9) },
  { weight: 0.7, draw: (img) => { straw(img, 22, 16, 11); straw(img, 17, 18, 7); straw(img, 8, 28, 6) } },
  { weight: 0.9, draw: (img) => { pebble(img, 9, 8, 3); pebble(img, 13, 11, 2); pebble(img, 23, 22, 4) } },
  // one large slab laid over the four stones' bed
  { weight: 0.5, draw: (img) => {
    rect(img, 0, 0, 31, 31, C.slab); rect(img, 0, 0, 31, 1, C.slabLt); rect(img, 0, 0, 1, 31, C.slabLt); rect(img, 1, 29, 31, 31, C.slabDk); rect(img, 0, 31, 32, 32, C.seamDk); rect(img, 31, 0, 32, 32, C.seamDk)
    for (const [x, y, w] of [[6, 8, 5], [19, 14, 4], [9, 22, 3], [22, 24, 5]]) { rect(img, x, y, x + w, y + 1, C.slabLt); rect(img, x + 1, y + 1, x + w, y + 2, C.slabDk) }
  } },
  // a drain grate
  { weight: 0.25, draw: (img) => {
    rect(img, 7, 7, 25, 25, C.ink); rect(img, 8, 8, 24, 24, C.iron); rect(img, 8, 8, 24, 9, C.ironLt); rect(img, 8, 8, 9, 24, C.ironLt); rect(img, 9, 23, 24, 24, C.ironDk)
    for (let x = 11; x < 22; x += 3) { rect(img, x, 11, x + 2, 21, C.pit); rect(img, x, 20, x + 2, 21, C.ironDk) }
    for (const [x, y] of [[9, 9], [22, 9], [9, 22], [22, 22]]) at(img, x, y, C.rust)
    rect(img, 8, 25, 26, 26, C.seamDk); rect(img, 13, 26, 15, 29, C.rust)
  } },
]
