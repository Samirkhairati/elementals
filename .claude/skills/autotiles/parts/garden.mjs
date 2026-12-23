// Garden grass and cobbles: chunky 2 px blocks with finer blades and grain over them. `gardengrass` (a plot lying on the
// path) and `cobblepath` (a path cut into the grass) draw the border between the two with the same code, so either way
// round looks alike. Every texture repeats after 32 px.
import { S, hash, hex, mod, newImage, noise } from '../lib.mjs'

const B = 2 // a block
const G = {
  base: ['#515a22', '#5a6223', '#646725', '#6c6d26', '#747228', '#7d792a'],
  blade: ['#868029', '#968c2c', '#a89a30'], bladeDk: ['#3d4722', '#475023'], gold: ['#b59d31', '#c9ac36', '#dcbd42'], pit: ['#2f4022', '#374523'],
  fringe: ['#222a20', '#273122', '#2e3924', '#394523'], fringeLt: ['#55602a', '#6d7029'],
  rim: ['#2f3b21', '#3d4a22', '#4c5723'], tip: ['#8f862c', '#b39b31', '#cdb03a'],
}
const P = {
  gap: ['#8a6247', '#976b4b', '#a37450', '#b07f58'],
  stone: ['#d9a36f', '#dfa974', '#e4ae77', '#e8b27b'], hi: ['#efba82', '#f6c48d'], lo: ['#c59263', '#cf9a69'], grain: '#d39d6b',
}
const pick = (list, k) => list[Math.max(0, Math.min(list.length - 1, Math.floor(k * list.length)))]
const inner = (x, y) => Math.min(x, y, S - 1 - x, S - 1 - y) // px to the tile's nearest edge

/** A tile of grass. Variants (`seed` above 0) differ only away from the edges, so any two of them join. */
export function grassTexture(seed = 0) {
  const px = Array.from({ length: S }, () => Array(S))
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const bx = x - (x % B), by = y - (y % B), w = seed ? Math.min(1, Math.max(0, (inner(bx, by) - 3) / 6)) : 0
    const at = (salt) => noise(bx, by, 4, salt) * 0.2 + noise(bx, by, 8, salt + 1) * 0.4 + hash(bx, by, salt + 2) * 0.4
    const v = at(301) * (1 - w) + (w ? at(301 + seed * 10) * w : 0)
    px[y][x] = pick(G.base, (v - 0.22) * 1.75)
  }
  const put = (x, y, c) => { px[mod(y, S)][mod(x, S)] = c }
  // marks near the edge are the same in every variant; the rest are the variant's own
  const marks = (count, salt, reach, draw) => {
    for (const s of seed ? [0, seed] : [0]) for (let i = 0; i < count; i++) {
      const r = (k) => hash(i, k, salt + s * 17), x = Math.floor(r(1) * S), y = Math.floor(r(2) * S)
      const free = inner(x, y) > reach
      if (seed ? free === (s > 0) : true) draw(x, y, r)
    }
  }
  marks(34, 401, 7, (x, y, r) => { const n = 2 + Math.floor(r(3) * 3), lean = r(4) < 0.5 ? -1 : 1; for (let j = 0; j < n; j++) put(x + (j > n / 2 ? lean : 0), y - j, pick(G.bladeDk, r(5))) })
  marks(76, 461, 7, (x, y, r) => { const n = 2 + Math.floor(r(3) * 4), lean = r(4) < 0.35 ? -1 : r(4) < 0.55 ? 0 : 1; for (let j = 0; j < n; j++) put(x + (j > n / 2 ? lean : 0), y - j, pick(G.blade, r(5) * 0.6 + (j / n) * 0.4)) })
  // dark and gold blocks only in the middle, scattered singly and in loose clumps: what sits on an edge would repeat in every tile
  const spot = (salt, k) => [6 + Math.floor(hash(k, salt, 501 + seed) * 10) * B, 6 + Math.floor(hash(k, salt, 531 + seed) * 10) * B]
  const block = (x, y, h, colour) => { for (let j = 0; j < h; j++) for (let i = 0; i < B; i++) if (x + i > 3 && x + i < S - 4 && y + j > 3 && y + j < S - 4) put(x + i, y + j, colour(i, j)) }
  for (let k = 0; k < 3 + (seed % 3); k++) { const [x, y] = spot(1, k); block(x, y, 2, () => pick(G.pit, hash(k, seed, 541))) }
  for (let k = 0; k < [3, 2, 4, 1, 5, 3, 4, 2][seed % 8]; k++) {
    const [cx, cy] = spot(2, k), n = 1 + Math.floor(hash(k, seed, 551) * 4)
    for (let m = 0; m < n; m++) {
      const x = cx + B * Math.round((hash(m, cx, 71) - 0.5) * 6), y = cy + B * Math.round((hash(m, cy, 72) - 0.5) * 5), tall = hash(m, cx + cy, 73) < 0.35 ? 4 : 2
      block(x, y, tall, (i, j) => G.gold[j === 0 ? (i ? 1 : 2) : i && j === tall - 1 ? 0 : 1])
    }
  }
  return px
}

const N = S / B // blocks across a tile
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
export const WOB_H = [0, 2, 0, 2, 2, 0, -2, 2, 0, 2, 0, 0, 2, -2, 2, 0].flatMap((v) => [v, v])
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
    const bx = x >> 1, by = y >> 1, k = hash(bx, by, 811), col = hash(bx, 3, 812), fine = hash(x, y, 813)
    if (on(x, y)) {
      let c = grass?.[y][x] ?? null
      const w = reach(x, y, -1, 0, 3), e = reach(x, y, 1, 0, 3), up = reach(x, y, 0, -1, 4), down = reach(x, y, 0, 1, 6)
      const side = Math.min(w || 9, e || 9)
      if (side === 1) c = k < 0.72 ? pick(G.rim, k + (fine - 0.5) * 0.3) : pick(G.tip, fine * 0.4)
      else if (side === 2) c = k < 0.4 ? pick(G.rim, 0.5 + fine * 0.5) : k < 0.72 ? pick(G.tip, k) : c ?? G.base[3]
      else if (side === 3 && k > 0.8) c = G.tip[1]
      if (up === 1) c = col < 0.45 ? pick(G.rim, k) : pick(G.tip, k * 0.6 + (x % B ? 0 : 0.3))
      else if (up === 2) c = k < 0.3 ? pick(G.rim, 0.4 + fine * 0.6) : pick(G.tip, 0.2 + col * 0.8)
      else if (up === 3 && k > 0.45) c = pick(G.tip, col * 0.8)
      else if (up === 4 && k > 0.8) c = G.blade[2]
      if (down) {
        const hang = [2, 5, 3, 4, 2, 4][Math.floor(col * 6)] // how high the dark reaches in this column
        if (down <= hang) c = down > 1 && k > 0.84 ? pick(G.fringeLt, fine) : pick(G.fringe, (down - 1.2) / 4 + (fine - 0.5) * 0.3)
        else if (down <= hang + 2 && col < 0.75) c = pick([...G.fringeLt, G.blade[0], G.tip[1]], (down - hang) * 0.25 + k * 0.5)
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
