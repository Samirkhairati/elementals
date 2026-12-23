// Garden grass and cobbles, made of 2 px blocks (the grass of nothing else; the stones have a finer grain). `gardengrass` (a plot lying on the
// path) and `cobblepath` (a path cut into the grass) draw the border between the two with the same code, so either way
// round looks alike. Every texture repeats after 32 px.
import { S, hash, hex, mod, newImage, noise } from '../lib.mjs'

const B = 2 // a block
const G = {
  base: ['#5f6625', '#656a25', '#6b6e26', '#717227'], dark: ['#4d5725', '#565f25'], soft: ['#7b7828', '#847d29'],
  gold: ['#8a8129', '#a8942d', '#c4a634', '#d8b63c'], // from a lit blade to a bright one
  fringe: ['#222a20', '#2a3422', '#344026', '#414e27'], fringeUp: ['#4a5626', '#566026'],
  rim: ['#2f3b22', '#3d4a24', '#4b5725'],
}
const P = {
  gap: ['#8a6247', '#976b4b', '#a37450', '#b07f58'],
  stone: ['#d9a36f', '#dfa974', '#e4ae77', '#e8b27b'], hi: ['#efba82', '#f6c48d'], lo: ['#c59263', '#cf9a69'], grain: '#d39d6b',
}
const pick = (list, k) => list[Math.max(0, Math.min(list.length - 1, Math.floor(k * list.length)))]
const N = S / B // blocks across a tile

// Lit blades, as the squares they are made of: [x, y, how many tall, how bright]. Squares touch at their corners.
const BLADES = [
  [[0, 1, 1, 2], [1, 0, 1, 3], [2, 1, 1, 2], [1, 2, 2, 1], [3, 2, 1, 1], [4, 0, 2, 3]],
  [[0, 1, 1, 2], [1, 0, 1, 2], [2, 1, 2, 1]],
  [[0, 1, 1, 1], [1, 0, 1, 2]],
  [[0, 1, 1, 1], [1, 2, 1, 1], [2, 0, 2, 2], [3, 1, 2, 3], [4, 0, 1, 2], [5, 1, 1, 1], [6, 1, 2, 2]],
  [[0, 0, 1, 2], [1, 1, 2, 3], [2, 0, 1, 2], [2, 3, 1, 1], [3, 2, 1, 1], [4, 0, 3, 3], [5, 3, 1, 1], [6, 2, 1, 2]],
  [[0, 0, 2, 1], [1, 2, 1, 2], [2, 1, 1, 1]],
  [[0, 2, 1, 1], [1, 1, 1, 2], [2, 0, 1, 1]],
  [[0, 0, 1, 1], [1, 1, 1, 0], [2, 0, 2, 2], [3, 2, 1, 1]],
]
/** What grows where in each variant: [blade, x, y] in blocks, clear of the tile's edges. */
const GROWTH = [
  [[1, 3, 3], [2, 10, 5], [5, 7, 10]], [[0, 2, 3], [2, 10, 10], [6, 10, 3]], [[3, 6, 9], [1, 2, 4], [2, 11, 3]], [[5, 10, 3], [0, 3, 9], [2, 5, 3]],
  [[4, 5, 3], [1, 2, 10], [2, 11, 11]], [[1, 10, 10], [7, 2, 4], [6, 5, 10], [2, 10, 4]], [[6, 4, 5], [0, 9, 9], [2, 11, 2]], [[0, 8, 7], [5, 2, 2], [1, 3, 11]],
  [[7, 9, 3], [3, 2, 9], [2, 3, 3]], [[1, 2, 10], [6, 10, 7], [0, 4, 2]], [[4, 3, 8], [5, 10, 2], [2, 4, 3]], [[3, 4, 2], [0, 9, 9], [6, 2, 9]],
]
export const GRASS_VARIANTS = GROWTH.length

/** A tile of grass, one colour to a block: a quiet green, a few darker blocks and lit blades. Variants join anywhere. */
export function grassTexture(seed = 0) {
  const grid = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => {
    const own = seed ? Math.min(1, Math.max(0, (Math.min(x, y, N - 1 - x, N - 1 - y) - 1) / 3)) : 0
    // small shifts of tone, in squares and upright pairs
    const at = (salt) => noise(x * B, y * B, 8, salt) * 0.55 + hash(x, (y + (x & 1)) >> 1, salt + 1) * 0.45
    return pick(G.base, (at(321) * (1 - own) + at(321 + seed * 10) * own - 0.2) * 1.65)
  }))
  // soft blades and the dark gaps between them, over the edges too: near an edge every variant has the same ones
  for (const own of seed ? [0, seed] : [0]) for (let k = 0; k < 30; k++) {
    const r = (n) => hash(k, n, 341 + own * 7), x = Math.floor(r(1) * N), y = Math.floor(r(2) * N), middle = Math.min(x, y, N - 1 - x, N - 1 - y) > 2
    if (seed && middle !== own > 0) continue
    const tones = k % 3 ? G.soft : G.dark, tone = pick(tones, r(3)), lean = r(4) < 0.5 ? 1 : -1
    for (let j = 0; j < (k % 3 ? 2 : 1) + (r(5) < 0.4 ? 1 : 0); j++) grid[mod(y + j, N)][mod(x + (k % 3 && j ? lean * j : 0), N)] = tone
  }
  for (const [b, x0, y0] of GROWTH[seed]) for (const [x, y, tall, bright] of BLADES[b]) for (let j = 0; j < tall; j++) grid[y0 + y + j][x0 + x] = G.gold[Math.max(0, bright - (j && j === tall - 1 ? 1 : 0))]
  return Array.from({ length: S }, (_, y) => Array.from({ length: S }, (_, x) => grid[y >> 1][x >> 1]))
}

/** The way from a to b across the tile's edges, whichever is shorter. */
const wrap = (d) => mod(d + N / 2, N) - N / 2
const far = (dx, dy) => Math.hypot(wrap(dx) * 0.86, wrap(dy) * 1.1) // stones are a little wider than tall
/** Twelve stones, scattered and then pushed apart until they lie evenly (in blocks). */
const STONES = (() => {
  let list = Array.from({ length: 12 }, (_, i) => ({ x: (((i % 3) + 0.5 + (Math.floor(i / 3) % 2) * 0.5) * N) / 3 + (hash(i, 1, 604) - 0.5) * 5, y: ((Math.floor(i / 3) + 0.5) * N) / 4 + (hash(i, 2, 604) - 0.5) * 4, tone: hash(i, 3, 604) }))
  for (let round = 0; round < 2; round++) {
    const sum = list.map(() => [0, 0, 0])
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const k = list.reduce((best, s, i) => (far(x + 0.5 - s.x, y + 0.5 - s.y) < far(x + 0.5 - list[best].x, y + 0.5 - list[best].y) ? i : best), 0)
      sum[k][0] += wrap(x + 0.5 - list[k].x); sum[k][1] += wrap(y + 0.5 - list[k].y); sum[k][2]++
    }
    list = list.map((s, i) => ({ ...s, x: mod(s.x + (sum[i][0] / sum[i][2]) * 0.7, N), y: mod(s.y + (sum[i][1] / sum[i][2]) * 0.7, N) }))
  }
  return list
})()

/** A tile of cobbles on the block grid, their corners rounded by a pixel. Variants move the stones in the middle. */
export function cobbleTexture(seed = 0) {
  const stones = STONES.map((s, i) => {
    const mid = seed && Math.max(Math.abs(s.x - N / 2), Math.abs(s.y - N / 2)) < 4.2
    return mid ? { x: s.x + (hash(i, seed, 611) - 0.5) * 2.4, y: s.y + (hash(i, seed, 612) - 0.5) * 2, tone: hash(i, seed, 613) } : s
  })
  const grid = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => {
    const near = stones.map((s, i) => [far(x + 0.5 - s.x, y + 0.5 - s.y), i]).sort((a, b) => a[0] - b[0])
    // a gap runs between two stones and opens up where three meet
    return near[1][0] - near[0][0] < 0.62 || near[2][0] - near[0][0] < 0.9 ? -1 : near[0][1]
  }))
  const at = (x, y) => grid[mod(y, N)][mod(x, N)]
  return Array.from({ length: S }, (_, y) => Array.from({ length: S }, (_, x) => {
    const bx = x >> 1, by = y >> 1, me = at(bx, by), k = hash(bx, by, 691), fine = hash(x, y, 692)
    const sx = x % B ? 1 : -1, sy = y % B ? 1 : -1 // towards the block's own corner
    if (me < 0) {
      const walls = [[0, -1], [0, 1], [-1, 0], [1, 0]].filter(([dx, dy]) => at(bx + dx, by + dy) >= 0).length
      return pick(P.gap, 0.62 - walls * 0.12 + k * 0.4 + (fine - 0.5) * 0.12)
    }
    if (at(bx + sx, by) !== me && at(bx, by + sy) !== me) return pick(P.gap, 0.75 + fine * 0.25) // the rounded corner
    const low = at(bx, by + 1) !== me, right = at(bx + 1, by) !== me, up = at(bx, by - 1) !== me, left = at(bx - 1, by) !== me
    if ((low && sy > 0) || (right && sx > 0 && k < 0.6)) return pick(P.lo, fine)
    if ((up || left) && k > 0.35) return pick(P.hi, k * 0.7 + (sy < 0 ? 0.2 : 0))
    return fine < 0.06 ? P.grain : fine > 0.96 ? P.hi[0] : pick(P.stone, stones[me].tone * 0.8 + k * 0.2)
  }))
}

/** The edge offsets of the grass, in whole blocks; blades hang to different lengths. */
export const WOB_H = [0, 2, 0, 2, 2, 0, 0, 2, 0, 2, 0, 0, 2, 0, 2, 0].flatMap((v) => [v, v])
export const WOB_V = [0, 0, 2, 0, 2, 2, 0, 0, 2, 0, 0, 2, 0, 2, 0, 0].flatMap((v) => [v, v])

/**
 * Draws grass where `isGrass` (asked per block, also outside the tile), with its border: a dark hanging fringe along the
 * south, bright tips along the north, a leafy rim at the sides, and its shade on the ground beside it.
 * `grass` / `ground`: textures, null = left transparent (the shade is then see-through).
 */
export function drawGarden(isGrass, { grass = null, ground = null }) {
  const img = newImage()
  const on = (x, y) => isGrass(Math.floor(x / B) * B, Math.floor(y / B) * B)
  // blocks to the border in a direction, up to `max` (0 = none that near)
  const reach = (x, y, dx, dy, max) => { for (let k = 1; k <= max; k++) if (on(x + dx * k * B, y + dy * k * B) !== on(x, y)) return k; return 0 }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const bx = x >> 1, by = y >> 1, k = hash(bx, by, 811), col = hash(bx, 3, 812)
    if (on(x, y)) { // whole blocks here too
      let c = grass?.[y][x] ?? null
      const w = reach(x, y, -1, 0, 2), e = reach(x, y, 1, 0, 2), up = reach(x, y, 0, -1, 3), down = reach(x, y, 0, 1, 6)
      const side = Math.min(w || 9, e || 9)
      if (side === 1) c = k < 0.75 ? pick(G.rim, k * 1.3) : G.gold[0]
      else if (side === 2) c = k < 0.3 ? G.rim[2] : k < 0.62 ? G.gold[k < 0.42 ? 2 : k < 0.52 ? 1 : 0] : c ?? G.base[2]
      if (up === 1) c = col < 0.45 ? pick(G.rim, k) : G.gold[col < 0.75 ? 1 : 2]
      else if (up === 2) c = k < 0.3 ? G.base[1] : G.gold[k < 0.55 ? 0 : k < 0.8 ? 2 : 1]
      else if (up === 3 && k > 0.5) c = G.gold[k > 0.8 ? 2 : 0]
      if (down) {
        const hang = [1, 3, 2, 5, 1, 4, 3, 2][Math.floor(col * 8)] // how high the dark reaches in this column
        if (down <= hang) c = down > 1 && k > 0.88 ? G.fringeUp[0] : G.fringe[Math.min(3, down - 1 + (k > 0.6 ? 1 : 0) - (down > 2 ? 1 : 0))]
        else if (down <= 5) c = down <= 3 ? G.fringeUp[k < 0.5 ? 0 : 1] : k < 0.35 ? G.fringeUp[1] : k > 0.8 ? G.gold[1] : c ?? G.base[0]
      }
      if (c) img[y][x] = hex(c)
    } else {
      const above = reach(x, y, 0, -1, 4), beside = Math.min(reach(x, y, 1, 0, 1) || 9, reach(x, y, -1, 0, 1) || 9)
      const a = above ? [0, 0.66, 0.54, 0.34, 0.15][above] + (k - 0.5) * 0.12 : beside === 1 ? 0.2 : 0
      if (ground) {
        const p = hex(ground[y][x]), q = hex('#2f2723')
        img[y][x] = a ? [0, 1, 2].map((i) => Math.round(p[i] + (q[i] - p[i]) * a)).concat(255) : p
      } else if (a) img[y][x] = hex('#2f2723', Math.round(a * 255))
    }
  }
  return img
}
