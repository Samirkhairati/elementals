// The forest's rocks, lantern, bench, stump, log, mushrooms, sign, fence and bridge.
import { Art, clamp, cloud, grain, mix, noise, ramp, random, shade } from './art.mjs'
import { BARK, LEAVES } from './plants.mjs'

export const STONE = ramp('#17171a', '#26272a', '#3a3b3b', '#53534e', '#706d62', '#918b79', '#b4ab90')
const WOOD = ramp('#1a110b', '#2d1c11', '#472d1a', '#644225', '#835a33', '#a47747', '#c49a62')
const IRON = ramp('#0f1012', '#1d1f22', '#31343a', '#4c5058', '#747982')
const MOSS = ramp('#1f2b14', '#344719', '#546624', '#7b8a33')
const FLAME = ramp('#a8441a', '#e28329', '#ffc861', '#fff2bd')

/** A boulder (or a few): flat facets lit from the upper left, moss on top. */
export function rock(width, height, seed) {
  const g = new Art(width, height), rnd = random(seed), foot = height - 5
  g.contact(width / 2, foot, width * 0.48, 5)
  const stones = [[0.42, 1, 0.36, 0.84], [0.74, 1, 0.23, 0.5], [0.16, 1.0, 0.14, 0.3]].sort((a, b) => b[3] - a[3])
  for (const [u, , rw, rh] of stones) {
    const cx = width * u, rx = width * rw, h = (height - 8) * rh, cy = foot - h * 0.42
    const sides = Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2 + rnd.between(-0.16, 0.16)
      return { a, r: rnd.between(0.88, 1.04) }
    })
    const facets = Array.from({ length: 7 }, () => ({ x: rnd.between(-0.7, 0.7), y: rnd.between(-0.8, 0.6), nx: rnd.between(-0.6, 0.6), ny: rnd.between(-0.7, 0.4) }))
    g.fill(cx - rx, cy - h * 0.6, cx + rx, foot, (x, y) => {
      const px = (x - cx) / rx, py = (y - cy) / (h * 0.58)
      const a = (Math.atan2(py, px) + Math.PI * 2) % (Math.PI * 2)
      const i = sides.findIndex((s, k) => a < (sides[k + 1]?.a ?? 9))
      const s0 = sides[Math.max(0, i)], s1 = sides[(Math.max(0, i) + 1) % 9]
      const edge = mix(s0.r, s1.r, clamp((a - s0.a) / 0.7))
      if (Math.hypot(px, py) > edge) return null
      let best = facets[0], d = 9
      for (const f of facets) { const q = Math.hypot(px - f.x, py - f.y); if (q < d) { d = q; best = f } }
      const light = 0.42 - (px * 0.42 + best.nx * 0.3) * 0.5 - (py * 0.62 + best.ny * 0.35) * 0.55 + (cloud(x, y, 9, seed) - 0.5) * 0.26
      if (py < -0.25 + (noise(x, y, 6, seed + 4) - 0.5) * 0.9 && noise(x, y, 11, seed + 9) > 0.42) return shade(MOSS, light + 0.12, x, y)
      return shade(STONE, light, x, y)
    })
  }
  g.rim([14, 16, 14], 0.5)
  return g
}

/** A leaning post with a lantern on a hook. The flame's spot is (31, 31). */
export function lamp() {
  const g = new Art(44, 92), foot = 87
  g.contact(15, foot, 13, 4)
  g.fill(11, 6, 18, foot, (x, y) => {
    const lean = Math.round((foot - y) * 0.015)
    const u = (x - 11 - lean) / 6
    return u < 0 || u > 1 ? null : shade(WOOD, 0.62 - u * 0.45 + (noise(x * 3, y * 0.35, 4, 2) - 0.5) * 0.4, x, y)
  })
  g.fill(10, 4, 19, 7, (x, y) => shade(WOOD, 0.75 - (y - 4) * 0.14, x, y))
  g.stroke(16, 13, 33, 11, (t, x, y) => shade(WOOD, 0.6 - t * 0.15, x, y), 1)
  g.stroke(16, 14, 33, 12, (t, x, y) => shade(WOOD, 0.35, x, y), 1)
  g.stroke(17, 24, 27, 13, (t, x, y) => shade(WOOD, 0.3, x, y), 2)
  g.stroke(31, 13, 31, 20, (t, x, y) => IRON[3])
  g.fill(27, 20, 35, 23, (x, y) => (Math.abs(x - 31) <= y - 19 ? shade(IRON, 0.7 - (x - 27) * 0.06, x, y) : null))
  g.fill(27, 24, 35, 36, (x, y) => {
    const d = Math.hypot((x - 31) / 4.4, (y - 31) / 7)
    if (x === 27 || x === 35) return shade(IRON, x === 27 ? 0.6 : 0.3, x, y)
    return shade(FLAME, 1.12 - d * 0.75, x, y, 0.4)
  })
  g.fill(26, 37, 36, 39, (x, y) => shade(IRON, 0.75 - (y - 37) * 0.3, x, y))
  for (const [x, y] of [[9, 84], [20, 85], [10, 82], [19, 83], [8, 86], [21, 86]]) g.stroke(x, y + 1, x + (x < 15 ? -2 : 2), y - 5, (t, px, py) => shade(LEAVES, 0.25 + t * 0.45, px, py))
  return g
}

const plank = (g, x0, y0, x1, y1, tone = 0, salt = 0) => g.fill(x0, y0, x1, y1, (x, y) => {
  const v = (y - y0) / Math.max(1, y1 - y0)
  return shade(WOOD, 0.66 + tone - v * 0.34 + (noise(x * 0.4, y * 3, 4, salt) - 0.5) * 0.34 - (x === x1 ? 0.2 : 0), x, y)
})

export function bench() {
  const g = new Art(72, 42), foot = 37
  g.contact(36, foot, 34, 5)
  for (const x of [9, 57]) { plank(g, x, 6, x + 4, foot, -0.24, x); plank(g, x + 1, 23, x + 4, foot + 2, -0.32, x + 1) }
  plank(g, 5, 6, 66, 10, 0.12, 1)
  plank(g, 5, 13, 66, 17, 0.02, 2)
  plank(g, 3, 22, 68, 24, 0.24, 3)
  plank(g, 3, 25, 68, 27, 0.06, 4)
  plank(g, 3, 28, 68, 30, -0.26, 5)
  g.rim([20, 12, 8], 0.4)
  return g
}

export function stump(seed) {
  const g = new Art(42, 36), rnd = random(seed), foot = 31
  g.contact(21, foot, 19, 4.5)
  g.fill(7, 12, 35, foot, (x, y) => {
    const u = (x - 21) / 14, flare = 0.86 + 0.16 * Math.max(0, (y - 24) / 7) + (noise(x, 3, 3, seed) - 0.5) * 0.12
    if (Math.abs(u) > flare || y > foot - 2 + Math.sqrt(Math.max(0, 1 - u * u)) * 3) return null
    return shade(BARK, 0.58 - u * 0.4 + (noise(x * 2.4, y * 0.5, 4, seed) - 0.5) * 0.6, x, y)
  })
  g.fill(8, 5, 34, 17, (x, y) => {
    const d = Math.hypot((x - 21) / 13, (y - 11) / 6)
    if (d > 1) return null
    return d > 0.88 ? shade(BARK, 0.75, x, y) : shade(WOOD, 0.8 - (Math.sin(d * 21) > 0.35 ? 0.2 : 0) - (x - 21) * 0.008 + (grain(x, y, 3) - 0.5) * 0.1, x, y)
  })
  for (let i = 0; i < 14; i++) { const x = rnd.between(7, 34); g.stroke(x, foot + 2, x + rnd.between(-2, 2), foot - rnd.between(3, 7), (t, px, py) => shade(LEAVES, 0.2 + 0.5 * t, px, py)) }
  return g
}

export function log(seed) {
  const g = new Art(92, 40), rnd = random(seed), foot = 34
  g.contact(46, foot, 44, 5)
  g.fill(10, 11, 84, foot, (x, y) => {
    const v = (y - 22 - (x - 46) * 0.03) / 11.5
    if (Math.abs(v) > 1 + (noise(x, 1, 7, seed) - 0.5) * 0.14 || x > 84 - v * v * 3) return null
    if (v < -0.28 + (noise(x, y, 7, seed + 2) - 0.5) * 0.8 && noise(x, 1, 16, seed + 5) > 0.4) return shade(MOSS, 0.72 - (v + 0.6) * 0.5 + (grain(x, y, 1) - 0.5) * 0.3, x, y)
    return shade(BARK, 0.52 - v * 0.42 + (noise(x * 0.45, y * 2.4, 4, seed) - 0.5) * 0.5, x, y)
  })
  g.fill(4, 11, 19, foot, (x, y) => {
    const d = Math.hypot((x - 11) / 7, (y - 21.5) / 11.5)
    if (d > 1) return null
    return d > 0.86 ? shade(BARK, 0.7, x, y) : shade(WOOD, 0.74 - (Math.sin(d * 17) > 0.3 ? 0.2 : 0) + (grain(x, y, 4) - 0.5) * 0.12, x, y)
  })
  for (let i = 0; i < 26; i++) { const x = rnd.between(6, 86); g.stroke(x, foot + 2, x + rnd.between(-2, 2), foot - rnd.between(2, 8), (t, px, py) => shade(LEAVES, 0.2 + 0.5 * t, px, py)) }
  g.rim([18, 14, 10], 0.35)
  return g
}

export function mushrooms(seed) {
  const g = new Art(28, 24), rnd = random(seed)
  g.contact(14, 20, 12, 3)
  const CAP = ramp('#4c130d', '#83231a', '#b63a25', '#de6740'), STEM = ramp('#7c6b52', '#b6a37f', '#e6d8b2')
  for (const [x, y, r] of [[18, 9, 5], [9, 6, 6.5], [14, 14, 3.6]]) {
    g.fill(x - 1, y, x + 1, y + r + 5, (px, py) => shade(STEM, 0.85 - (px - x + 1) * 0.3, px, py))
    g.fill(x - r, y - r * 0.8, x + r, y + 1, (px, py) => {
      const u = (px - x) / r, v = (py - y - 1) / (r * 0.95)
      return u * u + v * v > 1 ? null : grain(px, py, seed) > 0.9 ? [240, 224, 196] : shade(CAP, 0.55 - u * 0.35 - v * 0.35, px, py)
    })
  }
  for (let i = 0; i < 9; i++) { const x = rnd.between(3, 25); g.stroke(x, 21, x + rnd.between(-2, 2), 21 - rnd.between(3, 6), (t, px, py) => shade(LEAVES, 0.2 + 0.5 * t, px, py)) }
  return g
}

export function signpost() {
  const g = new Art(44, 48), foot = 43
  g.contact(22, foot, 13, 4)
  g.fill(19, 8, 24, foot, (x, y) => shade(BARK, 0.7 - (x - 19) * 0.09 + (noise(x * 3, y * 0.4, 4, 2) - 0.5) * 0.4, x, y))
  g.fill(3, 11, 41, 25, (x, y) => {
    if (x > 36 && Math.abs(y - 18) > 41 - x + 1.5) return null
    return shade(WOOD, 0.74 - (y - 11) * 0.028 + (noise(x * 0.35, y * 2.6, 4, 5) - 0.5) * 0.36, x, y)
  })
  for (const y of [15, 18, 21]) g.stroke(8, y, y === 21 ? 24 : 33, y, (t, x, yy) => (grain(x, yy, 7) > 0.22 ? WOOD[1] : WOOD[3]))
  g.rim([20, 12, 8], 0.55)
  return g
}

export function fence(seed) {
  const g = new Art(68, 42), rnd = random(seed), foot = 37
  g.contact(34, foot, 32, 3.5, 0.3)
  g.fill(2, 14, 65, 19, (x, y) => shade(WOOD, 0.62 - (y - 14) * 0.08 + (noise(x * 0.4, y * 3, 4, 1) - 0.5) * 0.4, x, y))
  g.fill(2, 25, 65, 29, (x, y) => shade(WOOD, 0.52 - (y - 25) * 0.08 + (noise(x * 0.4, y * 3, 4, 4) - 0.5) * 0.4, x, y))
  for (const x0 of [6, 30, 55]) {
    const top = 6 + Math.round(rnd() * 3)
    g.fill(x0, top, x0 + 6, foot, (x, y) => (y === top && (x === x0 || x === x0 + 6) ? null : shade(WOOD, 0.74 - (x - x0) * 0.08 + (noise(x * 3, y * 0.4, 4, x0) - 0.5) * 0.36 - (y < top + 2 ? -0.1 : 0), x, y)))
  }
  g.rim([20, 12, 8], 0.45)
  return g
}

/** A plank bridge, walked from left to right: the flat deck with the rail behind it, or (`front`) the rail before it. */
export function bridge({ front = false, width = 148, height = 84 } = {}) {
  const g = new Art(width, height), y0 = 20, y1 = 62
  const rail = (base, tone) => {
    for (const x0 of [4, width / 2 - 3, width - 11]) g.fill(x0, base - 20, x0 + 6, base, (x, y) => shade(WOOD, 0.66 + tone - (x - x0) * 0.08 + (noise(x * 3, y * 0.4, 4, x0) - 0.5) * 0.3, x, y))
    g.fill(2, base - 16, width - 3, base - 12, (x, y) => shade(WOOD, 0.74 + tone - (y - base + 16) * 0.1 + (noise(x * 0.35, y * 3, 4, 8) - 0.5) * 0.34, x, y))
  }
  if (front) {
    rail(y1 + 6, 0.08)
    return g
  }
  g.fill(4, y1 + 1, width - 5, y1 + 9, (x, y) => shade(WOOD, 0.3 - (y - y1) * 0.025 + (noise(x * 0.4, y * 2, 4, 2) - 0.5) * 0.3, x, y))
  const plankW = 8
  for (let i = 0, x0 = 2; x0 < width - 4; i++, x0 += plankW) {
    const jut = Math.round((grain(i, 1, 1) - 0.5) * 3), tone = (grain(i, 2, 1) - 0.5) * 0.18
    g.fill(x0, y0 + jut, Math.min(width - 3, x0 + plankW - 1), y1 + jut, (x, y) => {
      if (x === x0 + plankW - 1) return shade(WOOD, 0.1, x, y)
      return shade(WOOD, 0.6 + tone - (x - x0) * 0.025 + (noise(x * 2.4, y * 0.3, 4, i) - 0.5) * 0.34 + (y === y0 + jut ? 0.15 : 0), x, y)
    })
  }
  rail(y0 + 2, -0.04)
  return g
}
