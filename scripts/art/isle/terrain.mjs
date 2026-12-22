// The isle terrain tilesets: bank (land over water), water (animated), ground (grass + dry patches + decor), dock.
//   node scripts/art/isle/terrain.mjs [--force]
import { CLIFF_MARGINS, TEMPLATE, noise, shapeMask } from '../../../.claude/skills/autotiles/lib.mjs'
import { Canvas, P, hash, mod, terrainSet, writeAtlas } from './draw.mjs'

const S = 32
const ALL = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']
const WOB_H = [0,1,2,2,1,0,-1,-1,0,2,2,2,1,0,-1,0,1,2,2,1,0,-1,-1,0,1,1,2,2,1,0,-1,0]
const WOB_V = [0,1,2,1,0,-1,0,1,1,2,2,1,0,-1,-1,0,1,2,1,0,0,1,2,2,1,0,-1,0,1,1,0,0]
const { side: SIDE, south: SOUTH } = CLIFF_MARGINS

const blade = (c, x, y, h, lean, col) => c.line(x, y, x + lean, y - h, col)
function tuft(c, x, y, size, dark = P.grass[1], light = P.grass[2]) {
  blade(c, x - 2, y, size - 2, -1, light)
  blade(c, x, y, size, 0, dark)
  blade(c, x + 2, y, size - 1, 1, light)
  c.rect(x - 2, y, 5, 1, dark)
}

function meadow(x, y) {
  const h = hash(mod(x, 32), mod(y, 32), 43)
  if (h < 0.006 || hash(mod(x, 32), mod(y - 1, 32), 43) < 0.006) return P.grass[3]
  return h > 0.993 ? P.grass[5] : P.grass[4]
}
/** Soft patches and tufts kept clear of the tile's edges, so any variant sits beside any other. */
const MEADOW_DETAILS = [
  (c) => { c.ellipse(13, 13, 8, 4, P.grass[5]); c.ellipse(17, 15, 6, 3, P.grass[5]) },
  (c) => { c.ellipse(19, 20, 9, 4, P.grass[3]); c.ellipse(15, 18, 5, 3, P.grass[3]) },
  (c) => tuft(c, 12, 22, 5, P.grass[2], P.grass[3]),
  (c) => { tuft(c, 22, 12, 4, P.grass[2], P.grass[3]); tuft(c, 9, 25, 6, P.grass[2], P.grass[3]) },
  (c) => { c.ellipse(16, 16, 11, 7, P.grass[5]); c.ellipse(12, 14, 5, 3, P.grass[6]) },
  (c) => { for (const [x, y] of [[9, 10], [20, 17], [13, 23]]) { c.rect(x, y, 2, 1, P.grass[6]); c.set(x, y + 1, P.grass[3]) } },
]

// ---------------------------------------------------------------- bank
const WALL = 18
const PILLARS = [[2, 3], [8, 3.5], [15, 4.5], [22, 3], [27, 3.5]]
/** The rock face: upright broken columns, repeating every 32 px. */
function face(x, v) {
  let best = 9, side = 0
  for (const [cx, hw] of PILLARS) {
    const dx = (mod(x - cx + 16 + (v > 8 ? 2 : 0), 32) - 16) / hw
    if (Math.abs(dx) < best) { best = Math.abs(dx); side = dx }
  }
  if (best > 0.95) return 1
  let l = 3.1 - side * 1.3 - v * 0.14 + (hash(mod(x, 32) >> 1, v >> 1, 51) - 0.5) * 1.1
  if (v === 7 + (mod(x, 32) >> 3) % 3) l -= 1.4
  return Math.max(1, Math.min(5, Math.round(l)))
}

function bankTile(bits) {
  const top = shapeMask(bits, { ...CLIFF_MARGINS, round: 10, wobH: WOB_H, wobV: WOB_V })
  const has = (b) => bits.includes(b)
  const c = new Canvas(S, 2 * S)
  const kind = Array.from({ length: 2 * S }, () => Array(S).fill(''))
  const set = (x, y, col, k, a) => { c.px[y][x] = null; c.set(x, y, col, a); kind[y][x] = k }
  const isTop = (x, y) => y >= 0 && y < S && top(x, y)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (top(x, y)) set(x, y, meadow(x, y), 'top')

  // the face under southern edges
  for (let y = 0; y < 2 * S; y++) for (let x = 0; x < S; x++) {
    if (isTop(x, y)) continue
    let d = 0
    for (let k = 1; k <= WALL + 3; k++) if (isTop(x, y - k)) { d = k; break }
    if (!d) continue
    if (has('s')) {
      const notch = (has('w') && !has('sw') && x < SIDE + 1) || (has('e') && !has('se') && x > 30 - SIDE)
      if (!notch || y - d === S - 1) continue
    }
    let end = 0
    if (!has('w') && x < SIDE + 4) end = Math.max(end, SIDE + 4 - x)
    if (!has('e') && x > 27 - SIDE) end = Math.max(end, x - (27 - SIDE))
    const len = WALL + Math.sign(WOB_H[(x + 5) % 32]) - Math.round(end * 0.6)
    if (d > len) continue
    let level = d <= 1 ? 5 : d <= 3 ? Math.min(face(x, d), 3) : face(x, d)
    if (d > len - 3) level = 1
    set(x, y, d === len ? P.ink : P.earth[level], 'wall')
  }

  // the rocky rim around the other edges
  const near = (x, y) => {
    let best = 99
    for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
      const ny = y + dy
      if (ny < S && ny >= 0 && top(x + dx, ny)) best = Math.min(best, Math.hypot(dx, dy))
    }
    return best
  }
  for (let y = 0; y < 2 * S; y++) for (let x = 0; x < S; x++) {
    if (kind[y][x] || (y >= S && has('s'))) continue
    const d = near(x, y)
    const reach = 4.4 + (noise(x, y, 4, 61) > 0.5 ? 1.2 : 0)
    if (d > reach) continue
    const lump = noise(x, y, 8, 62)
    let level = d < 1.6 ? (lump > 0.45 ? 5 : 4) : d < 3.2 ? (lump > 0.5 ? 4 : 3) : lump > 0.55 ? 3 : 2
    set(x, y, d > reach - 1.1 ? P.ink : P.earth[level], 'rim')
  }

  // grass hanging over the rim, a shaded lip inside it
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (kind[y][x] !== 'top') continue
    const edge = [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => y + dy >= 0 && y + dy < S && !top(x + dx, y + dy))
    if (edge) set(x, y, P.grass[hash(x, y, 63) < 0.5 ? 1 : 2], 'top')
  }
  for (let y = 1; y < S + 3; y++) for (let x = 0; x < S; x++) {
    if (kind[y][x] !== 'top' && kind[y - 1][x] === 'top' && kind[y][x] && noise(x, 7, 8, 64) > 0.72) {
      set(x, y, P.grass[1], 'top')
      if (hash(x, 8, 65) < 0.3) set(x, y + 1, P.grass[0], 'top')
    }
  }

  // the water it stands in: a shadow and a broken line of foam
  for (let y = 1; y < 2 * S; y++) for (let x = 0; x < S; x++) {
    if (kind[y][x] || (y >= S && has('s'))) continue
    let d = 0
    for (let k = 1; k <= 4; k++) if (y - k >= 0 && (kind[y - k][x] === 'wall' || kind[y - k][x] === 'rim')) { d = k; break }
    if (!d || (y - d >= 0 && !kind[y - d][x])) continue
    if (d === 1 && hash(x >> 1, y >> 1, 66) < 0.45) set(x, y, P.water[4], 'foam')
    else set(x, y, '#0e1030', 'shadow', [0, 140, 105, 70, 40][d])
  }
  const tall = kind.slice(S).some((r) => r.some(Boolean))
  return { img: tall ? c.rows() : c.rows().slice(0, S), tall }
}

function bankCollision(bits, tall) {
  const has = (b) => bits.includes(b)
  const polygons = []
  const rect = (x0, y0, x1, y1) => polygons.push([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }])
  const foot = tall ? S - SOUTH + WALL : S
  if (!has('n')) rect(0, 0, 32, 8)
  if (!has('w')) rect(0, 0, 8, 32)
  if (!has('e')) rect(24, 0, 32, 32)
  if (!has('s')) rect(0, 24, 32, foot)
  if (has('n') && has('w') && !has('nw')) rect(0, 0, 8, 8)
  if (has('n') && has('e') && !has('ne')) rect(24, 0, 32, 8)
  if (has('s') && has('w') && !has('sw')) rect(0, 24, 8, foot)
  if (has('s') && has('e') && !has('se')) rect(24, 24, 32, foot)
  return polygons
}

const tall = (data) => Object.assign(data, { size: { w: 1, h: 2 }, origin: { x: 0, y: S }, z: 1 })
const bank = TEMPLATE.map(({ x, y, bits }) => {
  const t = bankTile(bits)
  const polygons = bankCollision(bits, t.tall)
  const data = polygons.length ? { collision: { polygons } } : {}
  if (t.tall) tall(data)
  return { col: x, row: y * 2, img: t.img, bits, data, weight: 1 }
})
MEADOW_DETAILS.forEach((detail, col) => {
  const c = new Canvas(S, S)
  c.rect(0, 0, S, S, (i, j) => meadow(i, j))
  detail(c)
  bank.push({ col, row: 8, img: c.rows(), bits: ALL, weight: 0.12, data: {} })
})
writeAtlas('isle-bank', 12, bank, [terrainSet('islebank', 'Isle Bank', 'Island', '#b6cf8b', bank)])

// ---------------------------------------------------------------- water
const DEEP = '#20255a'
/** One water tile, `frame` of 4. `kind`: 0 calm, 1 dashes, 2 sparkle, 3 swell, 4 drifting flecks, 5 deep. */
function water(kind, frame) {
  const c = new Canvas(S, S)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    c.set(x, y, P.water[1])
  }
  const bob = [0, 1, 2, 1][frame]
  const dash = (x, y, w, col) => c.rect(x, y, w, 1, col)
  if (kind === 6) { c.ellipse(11, 9, 8, 1.6, DEEP); c.ellipse(15, 11, 5, 1.2, DEEP) }
  if (kind === 7) { c.ellipse(20, 23, 9, 1.6, DEEP) }
  if (kind === 8) { c.ellipse(17, 8, 7, 1.6, P.water[2]); c.ellipse(9, 24, 5, 1.4, DEEP) }
  if (kind === 1) { dash(5 + bob, 9, 6, P.water[3]); dash(7 + bob, 10, 3, P.water[2]); dash(18 - bob, 23, 7, P.water[3]) }
  if (kind === 2) {
    const [x, y] = [14, 15]
    if (frame === 0) dash(x, y, 2, P.water[4])
    if (frame === 1) { dash(x - 1, y, 4, P.water[5]); dash(x, y - 1, 2, P.water[4]) }
    if (frame === 2) { dash(x - 2, y, 6, P.water[5]); dash(x, y, 2, P.water[6]); c.rect(x, y - 1, 2, 3, P.water[6]) }
    if (frame === 3) dash(x - 1, y, 3, P.water[4])
  }
  if (kind === 3) {
    c.ellipse(16 + bob, 16, 10, 4, P.water[2])
    c.ellipse(16 + bob, 17, 9, 3, P.water[1])
  }
  if (kind === 4) { dash(8 + bob * 2, 7, 2, P.water[5]); dash(22 - bob, 20, 3, P.water[4]); dash(12 + bob, 26, 1, P.water[5]) }
  if (kind === 5) { c.ellipse(15, 14, 9, 6, DEEP); c.ellipse(20, 19, 6, 4, DEEP) }
  return c.rows()
}
const WEIGHTS = [9, 2, 0.5, 2, 1, 2, 2.5, 2.5, 2.5]
const waterTiles = [], waterSet = []
WEIGHTS.forEach((weight, kind) => {
  const col = (kind % 3) * 4, row = Math.floor(kind / 3)
  for (let frame = 0; frame < 4; frame++) {
    const data = frame === 0 && [1, 2, 3, 4].includes(kind) ? { animation: { frames: 4, columns: 0, fps: 3, mode: 'random' } } : {}
    waterTiles.push({ col: col + frame, row, img: water(kind, frame), data })
  }
  waterSet.push({ col, row, bits: ALL, weight })
})
writeAtlas('isle-water', 12, waterTiles, [terrainSet('islewater', 'Night Water', 'Water', '#232a60', waterSet)])

// ---------------------------------------------------------------- ground overlays and decor
function overlay(bits, paint, fringe) {
  const mask = shapeMask(bits, { side: 7, north: 7, south: 9, round: 9, wobH: WOB_V, wobV: WOB_H })
  const c = new Canvas(S, S)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (!mask(x, y)) {
      // a ragged, see-through rim of single pixels
      const nearby = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => mask(x + dx, y + dy))
      if (nearby && hash(x, y, 81) < 0.5) c.set(x, y, fringe, 170)
      continue
    }
    c.set(x, y, paint(x, y))
  }
  return c
}
function grassPaint(x, y) {
  const f = noise(x, y, 4, 82) * 0.6 + noise(x, y, 8, 83) * 0.4
  const h = hash(x, y >> 1, 84)
  if (h < 0.035) return P.grass[2]
  if (h > 0.975) return P.grass[4]
  return f < 0.2 ? P.grass[2] : P.grass[3]
}
function dryPaint(x, y) {
  const f = noise(x, y, 4, 85) * 0.6 + noise(x, y, 8, 86) * 0.4
  return f > 0.62 ? P.dry[3] : f < 0.36 ? P.dry[1] : P.dry[2]
}

const ground = [], grassSet = [], drySet = []
TEMPLATE.forEach(({ x, y, bits }) => {
  ground.push({ col: x, row: y, img: overlay(bits, grassPaint, P.grass[2]).rows() })
  grassSet.push({ col: x, row: y, bits, weight: bits.length === 8 ? 12 : 1 })
  ground.push({ col: x, row: y + 4, img: overlay(bits, dryPaint, P.dry[2]).rows() })
  drySet.push({ col: x, row: y + 4, bits, weight: bits.length === 8 ? 10 : 1 })
})
// taller blades among the plain grass
;[[[10, 20, 7], [22, 13, 6]], [[15, 17, 9], [7, 11, 5], [24, 25, 6]], [[20, 21, 7]]].forEach((tufts, i) => {
  const c = overlay(ALL, grassPaint, P.grass[2])
  for (const [x, y, h] of tufts) tuft(c, x, y, h, P.grass[0], P.grass[1])
  ground.push({ col: i, row: 8, img: c.rows() })
  grassSet.push({ col: i, row: 8, bits: ALL, weight: 1.5 })
})
// row 9: loose decor, painted on a layer above
const decor = [
  (c) => tuft(c, 16, 26, 9, P.grass[0], P.grass[1]),
  (c) => { tuft(c, 10, 24, 7, P.grass[0], P.grass[1]); tuft(c, 21, 28, 11, P.grass[0], P.grass[2]); tuft(c, 16, 20, 6) },
  (c) => { for (const [x, y] of [[5, 26], [9, 24], [13, 27], [17, 23], [21, 26], [25, 24]]) tuft(c, x, y, 8, P.grass[0], P.grass[1]) },
  (c) => { for (const [x, y] of [[9, 12], [21, 17], [14, 24]]) { c.rect(x, y, 2, 2, P.white[4]); c.set(x, y + 2, P.grass[1]); c.set(x + 1, y + 2, P.gold[2]) } },
  (c) => { for (const [x, y] of [[11, 15], [18, 20], [23, 10]]) { c.rect(x, y, 3, 1, P.gold[3]); c.rect(x + 1, y - 1, 1, 3, P.gold[4]); c.set(x + 1, y + 2, P.grass[0]) } },
  (c) => { c.ball(12, 21, 3.5, 2.5, P.white.slice(0, 3)); c.ball(19, 24, 2.5, 2, P.white.slice(0, 3)); c.ball(21, 15, 1.5, 1.5, P.white.slice(0, 3)); c.outline(P.grass[0]) },
  (c) => { for (let i = 0; i < 26; i++) c.rect(4 + Math.floor(hash(i, 1, 90) * 24), 8 + Math.floor(hash(i, 2, 90) * 18), 1 + (i % 2), 1, P.grass[i % 3 === 0 ? 1 : 2]) },
  (c) => { blade(c, 12, 27, 14, -3, P.grass[1]); blade(c, 15, 27, 17, 0, P.grass[0]); blade(c, 18, 27, 13, 3, P.grass[1]); blade(c, 21, 27, 8, 5, P.grass[2]); c.rect(10, 27, 13, 1, P.grass[0]) },
]
decor.forEach((draw, col) => {
  const c = new Canvas(S, S)
  draw(c)
  ground.push({ col, row: 9, img: c.rows() })
})
writeAtlas('isle-ground', 12, ground, [
  terrainSet('isletallgrass', 'Isle Grass', 'Deep Grass', '#96b57c', grassSet),
  terrainSet('isledry', 'Isle Dry Ground', 'Dry Ground', '#d8c67f', drySet),
])

// ---------------------------------------------------------------- dock
const W = P.wood
function plank(x, y) {
  const board = Math.floor(y / 8), v = y % 8
  if (v === 7) return W[1]
  if (mod(x + board * 13, 32) === 0) return W[1]
  if ((mod(x + board * 13, 32) === 3 || mod(x + board * 13, 32) === 29) && v === 3) return W[0]
  const grain = noise(x, board * 8 + (v >> 1) * 5, 8, 91 + board)
  if (v === 0) return W[4]
  return grain > 0.68 ? W[4] : grain < 0.32 ? W[2] : W[3]
}
function dockTile(bits) {
  const has = (b) => bits.includes(b)
  const c = new Canvas(S, 2 * S)
  const x0 = has('w') ? 0 : 3, x1 = has('e') ? 32 : 29, y0 = has('n') ? 0 : 4, y1 = has('s') ? 32 : 24
  const notches = [['nw', 0, 0], ['ne', 24, 0], ['sw', 0, 24], ['se', 24, 24]].filter(([d]) => !has(d) && has(d[0]) && has(d[1]))
  const open = (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1 && !notches.some(([, nx, ny]) => x >= nx && x < nx + 8 && y >= ny && y < ny + 8)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (open(x, y)) c.set(x, y, plank(x, y))
  // side and end beams
  const beam = (x, y, w, h, upright) => c.rect(x, y, w, h, (i, j) => {
    const across = upright ? i : j, size = upright ? w : h
    return across === 0 ? W[5] : across === size - 1 ? W[1] : hash((x + i) >> 2, (y + j) >> 2, 92) < 0.3 ? W[2] : W[3]
  })
  if (!has('w')) beam(x0, y0, 4, y1 - y0, true)
  if (!has('e')) beam(x1 - 4, y0, 4, y1 - y0, true)
  if (!has('n')) beam(x0, y0, x1 - x0, 4, false)
  for (const [d, nx, ny] of notches) { beam(d[1] === 'w' ? 8 : 20, ny, 4, 8, true); beam(nx, d[0] === 'n' ? 8 : 20, 8, 4, false) }
  // the front: a thick board and legs standing in the water
  const front = (xa, xb, top) => {
    c.rect(xa, top, xb - xa, 6, (i, j) => (j === 0 ? W[4] : j === 5 ? P.ink : mod(xa + i, 16) === 0 ? W[0] : W[j < 3 ? 2 : 1]))
    for (let x = xa; x < xb; x++) for (let k = 0; k < 4; k++) c.set(x, top + 6 + k, '#0e1030', [150, 110, 70, 40][k])
  }
  const leg = (x, top) => {
    c.rect(x, top, 6, 13, (i) => [P.ink, W[3], W[2], W[1], W[1], P.ink][i])
    c.rect(x - 1, top + 12, 8, 1, P.water[4])
  }
  if (!has('s')) {
    front(x0, x1, y1)
    if (!has('w')) leg(x0, y1 + 3)
    if (!has('e')) leg(x1 - 6, y1 + 3)
  }
  for (const [d, nx] of notches.map((n) => [n[0], n[1]])) if (d[0] === 's') front(nx, nx + 8, 24)
  // log posts at the outer corners
  const post = (x, y) => {
    c.rect(x, y + 2, 6, 7, (i) => [P.ink, W[3], W[3], W[2], W[1], P.ink][i])
    c.ellipse(x + 3, y + 2, 3, 2.5, (nx, ny) => (nx * nx + ny * ny > 0.55 ? P.ink : ny < 0 ? W[5] : W[4]))
  }
  for (const [a, b, x, y] of [['n', 'w', x0 - 1, y0 - 3], ['n', 'e', x1 - 5, y0 - 3], ['s', 'w', x0 - 1, y1 - 8], ['s', 'e', x1 - 5, y1 - 8]]) if (!has(a) && !has(b)) post(x, y)
  // ink around the deck
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (c.px[y][x]) continue
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => open(x + dx, y + dy))) c.set(x, y, P.ink)
  }
  const isTall = c.rows().slice(S).some((r) => r.some(Boolean))
  return { img: isTall ? c.rows() : c.rows().slice(0, S), tall: isTall }
}
const dock = TEMPLATE.map(({ x, y, bits }) => {
  const t = dockTile(bits)
  return { col: x, row: y * 2, img: t.img, bits, data: t.tall ? tall({}) : {} }
})
// row 8: the warm ramp that bridges land and dock (top, middle, bottom: stack them, or lay it as one brush)
;['top', 'middle', 'bottom'].forEach((part, col) => {
  const c = new Canvas(S, S)
  const from = part === 'top' ? 3 : 0, to = part === 'bottom' ? 29 : 32
  c.rect(2, from, 28, to - from, (i, j) => {
    const y = from + j
    if (i === 0 || i === 27) return P.ink
    if (i < 3 || i > 24) return i === 1 || i === 25 ? P.warm[4] : P.warm[1]
    if (mod(i, 6) === 2) return P.warm[1]
    const grain = noise(i * 5, y, 8, 93)
    return mod(i, 6) === 3 ? P.warm[4] : grain > 0.66 ? P.warm[3] : grain < 0.3 ? P.warm[1] : P.warm[2]
  })
  if (part === 'top') c.rect(2, 3, 28, 3, (i, j) => (j === 0 ? P.ink : P.warm[j === 1 ? 4 : 2]))
  if (part === 'bottom') c.rect(2, 26, 28, 4, (i, j) => (j === 3 ? P.ink : P.warm[j === 0 ? 4 : 1]))
  dock.push({ col, row: 8, img: c.rows() })
})
// ... and the same laid east to west (left, middle, right)
;['left', 'middle', 'right'].forEach((part, k) => {
  const c = new Canvas(S, S)
  const from = part === 'left' ? 3 : 0, to = part === 'right' ? 29 : 32
  c.rect(from, 2, to - from, 28, (i, j) => {
    const x = from + i
    if (j === 0 || j === 27) return P.ink
    if (j < 4) return P.warm[j === 1 ? 4 : j === 2 ? 2 : 0]
    if (j > 22) return P.warm[j === 23 ? 4 : j < 26 ? 2 : 1]
    if (mod(x, 6) === 2) return P.warm[0]
    const grain = noise(x, j * 5, 8, 94)
    return mod(x, 6) === 3 ? P.warm[4] : grain > 0.66 ? P.warm[3] : grain < 0.3 ? P.warm[1] : P.warm[2]
  })
  if (part !== 'middle') {
    const x = part === 'left' ? 1 : 25
    for (const y of [0, 22]) c.rect(x, y, 6, 9, (i, j) => (i === 0 || i === 5 || j === 8 ? P.ink : j < 2 ? P.wood[5] : P.wood[i < 3 ? 3 : 1]))
  }
  dock.push({ col: 3 + k, row: 8, img: c.rows() })
})
writeAtlas('isle-dock', 12, dock, [terrainSet('isledock', 'Plank Dock', 'Dock', '#8b716c', dock.filter((t) => t.bits))])
