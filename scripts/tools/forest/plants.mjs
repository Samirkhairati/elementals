// The forest's trees and plants. The light comes from the upper left: tips and left sides are warm, the inside is blue-green.
import { Art, clamp, cloud, grain, mix, noise, ramp, random, shade, smooth } from './art.mjs'

export const NEEDLES = ramp('#0c1714', '#12211a', '#182d20', '#213b26', '#2d4b2a', '#40602f', '#5b7736', '#80913f')
export const LEAVES = ramp('#141d12', '#1f2c17', '#2f3f1c', '#455522', '#617029', '#838b33', '#a9a440', '#cdbf58')
export const AUTUMN = ramp('#2a150d', '#46200f', '#6b3112', '#934717', '#b8621e', '#d5842b', '#eaa840', '#f5cb68')
export const BARK = ramp('#17100c', '#261a12', '#3a281a', '#523a25', '#6e5033', '#8f6d47')
const FERN = ramp('#101c11', '#1b2f19', '#2b4721', '#41622a', '#5f8035', '#88a046')
const REED = ramp('#14210f', '#24391a', '#3b5423', '#5a7330', '#819440', '#adb257')
const LIGHT = [-0.55, -0.83]

/** A trunk from (cx, top) to the foot, flaring into roots. */
function trunk(g, cx, top, foot, half, rnd) {
  for (let y = Math.round(top); y <= foot; y++) {
    const down = (y - top) / Math.max(1, foot - top)
    const w = half * (0.8 + 0.25 * down + 0.95 * Math.max(0, down - 0.72) ** 1.3 * 3)
    for (let x = Math.floor(cx - w); x <= cx + w; x++) {
      const u = (x - cx) / w
      const bark = noise(x * 2.6, y * 0.5, 5, 9) * 0.45
      g.px(x, y, shade(BARK, 0.42 - u * 0.36 + bark - 0.18 - (1 - down) * 0.22, x, y))
    }
  }
  for (const side of [-1, 1]) {
    const len = half * rnd.between(1.5, 2.3)
    g.stroke(cx + side * half * 0.6, foot - 3, cx + side * len, foot + 1, (t, x, y) => shade(BARK, 0.4 - side * 0.12 - t * 0.2, x, y), 2)
  }
}

/** A conifer: tiers of boughs from the ground up, every bough a fan of hanging needles. */
export function pine(width, height, seed, { trunkShare = 0.13, ramp: colours = NEEDLES, lean = 0 } = {}) {
  const g = new Art(width, height), rnd = random(seed), cx = width / 2, foot = height - 5
  g.contact(cx, foot, width * 0.34, 6)
  trunk(g, cx, foot - height * (trunkShare + 0.16), foot, Math.max(3, width * 0.045), rnd)
  const top = 3, bottom = foot - height * trunkShare
  const tiers = Math.round((bottom - top) / 9.5)
  for (let i = tiers; i >= 0; i--) {
    const t = i / tiers
    const y0 = mix(top + 3, bottom - width * 0.12, t)
    const reach = (0.05 + 0.95 * t ** 0.88) * (width / 2 - 4) * rnd.between(0.8, 1.02)
    const mid = cx + lean * (1 - t) * 6
    // the boughs at the back first, then to the front
    const boughs = Math.max(4, Math.round(5 + reach / 3.2))
    const list = Array.from({ length: boughs }, (_, k) => ({ a: ((k + rnd()) / boughs) * 2 - 1, front: rnd() })).sort((p, q) => Math.abs(q.a) - Math.abs(p.a) + (p.front - q.front) * 0.5)
    for (const { a } of list) {
      const long = reach * rnd.between(0.82, 1.06)
      const ex = mid + a * long
      const hang = (0.24 + 0.2 * Math.sqrt(1 - a * a)) * long + 3
      const steps = Math.max(5, Math.round(long * 1.25))
      const tone = rnd.between(-0.09, 0.09)
      for (let s = 0; s <= steps; s++) {
        const p = s / steps
        const bx = mix(mid, ex, p), by = y0 + hang * p ** 1.25
        const len = mix(3, 8.5, Math.sin(Math.min(1, p * 1.1) * Math.PI * 0.62)) * (0.55 + 0.45 * Math.min(1, reach / 30)) * rnd.between(0.7, 1.2)
        const out = (a * 0.75 + rnd.between(-0.45, 0.45)) * len * 0.8
        const light = 0.16 + 0.47 * p ** 1.6 - a * 0.17 + tone + (1 - t) * 0.1 + rnd.between(-0.07, 0.07)
        g.stroke(bx, by, bx + out, by + len, (k, x, y) => shade(colours, light + 0.05 - k * 0.2, x, y))
        // snow of light on the upper edge of the tips
        if (p > 0.6 && a < 0.55 && rnd() < 0.5) g.px(bx, by - 1, shade(colours, light + 0.24, bx | 0, by | 0))
      }
    }
  }
  g.stroke(cx + lean * 6, top + 8, cx + lean * 6, 1, (k, x, y) => shade(colours, 0.35 + k * 0.3, x, y))
  return g
}

/** Leaves on a ball: lit where it faces the light, dark below. */
function leafBall(g, bx, by, r, colours, rnd, { squash = 0.85, tone = 0, dense = 1.25 } = {}) {
  g.fill(bx - r * 0.86, by - r * squash * 0.86, bx + r * 0.86, by + r * squash * 0.86, (x, y) => {
    const d = Math.hypot((x - bx) / (r * 0.86), (y - by) / (r * squash * 0.86))
    return d + noise(x, y, 4, 3) * 0.3 < 1.05 ? shade(colours, 0.1 + tone * 0.5, x, y) : null
  })
  const count = Math.round(r * r * dense)
  const leaves = Array.from({ length: count }, () => {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 1.04
    return { u: Math.cos(a) * d, v: Math.sin(a) * d, jitter: rnd.between(-0.13, 0.13), kind: rnd() }
  }).sort((p, q) => q.v - p.v)
  for (const { u, v, jitter, kind } of leaves) {
    const z = Math.sqrt(Math.max(0, 1 - u * u - v * v))
    const light = clamp(0.3 + 0.36 * (u * LIGHT[0] + v * LIGHT[1]) + 0.2 * z + jitter + tone, 0.03, 0.99)
    const x = Math.round(bx + u * r), y = Math.round(by + v * r * squash)
    const c = shade(colours, light, x, y)
    g.px(x, y, c)
    if (kind < 0.7) g.px(x + 1, y, c)
    if (kind < 0.42) g.px(x, y + 1, shade(colours, light - 0.12, x, y))
    if (kind > 0.88) g.px(x - 1, y - 1, shade(colours, light + 0.1, x, y))
  }
}

/** A broadleaf tree. */
export function oak(width, height, seed, colours = LEAVES) {
  const g = new Art(width, height), rnd = random(seed), cx = width / 2, foot = height - 6
  g.contact(cx, foot, width * 0.34, 8)
  const crownY = height * 0.4, crownR = width * 0.36
  trunk(g, cx, crownY, foot, width * 0.055, rnd)
  for (const side of [-1, 1]) g.stroke(cx, height * 0.68, cx + side * width * 0.2, height * 0.46, (t, x, y) => shade(BARK, 0.3 - side * 0.1, x, y), 4)
  const balls = []
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd.between(-0.2, 0.2)
    balls.push({ x: cx + Math.cos(a) * crownR * 0.8, y: crownY + Math.sin(a) * height * 0.21, r: width * rnd.between(0.15, 0.2) })
  }
  for (let i = 0; i < 6; i++) balls.push({ x: cx + rnd.between(-0.55, 0.55) * crownR, y: crownY + rnd.between(-0.16, 0.13) * height, r: width * rnd.between(0.16, 0.21) })
  // the lower balls at the back, the upper and middle ones over them
  balls.sort((a, b) => b.y - a.y)
  for (const b of balls) leafBall(g, b.x, b.y, b.r, colours, rnd, { tone: clamp((crownY - b.y) / height, -0.2, 0.2) * 0.75 })
  // gaps where the sky side shows and loose leaves at the rim
  for (let i = 0; i < 90; i++) {
    const b = rnd.pick(balls), a = rnd() * Math.PI * 2, d = b.r * rnd.between(0.95, 1.12)
    g.px(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d * 0.85, shade(colours, rnd.between(0.25, 0.7), i, i * 3))
  }
  return g
}

export function bush(width, height, seed, colours = LEAVES, berries = null) {
  const g = new Art(width, height), rnd = random(seed), foot = height - 4
  g.contact(width / 2, foot, width * 0.46, 4)
  const r = height * 0.33
  const spots = [[0.28, 0.6], [0.72, 0.62], [0.5, 0.42], [0.38, 0.66], [0.62, 0.7]]
  for (const [u, v] of spots) leafBall(g, width * u, height * v, r * rnd.between(0.85, 1.05), colours, rnd, { squash: 0.8 })
  if (berries) for (let i = 0; i < width / 4; i++) {
    const x = Math.round(rnd.between(0.16, 0.84) * width), y = Math.round(rnd.between(0.3, 0.8) * height)
    if (g.alpha(x, y) > 200) { g.px(x, y, berries[1]); g.px(x + 1, y, berries[0]); g.px(x, y + 1, berries[0]) }
  }
  return g
}

/** Long blades from one foot, bending outward. */
function blades(g, cx, foot, count, tall, spread, colours, rnd) {
  const list = Array.from({ length: count }, (_, i) => ({ a: ((i + rnd()) / count) * 2 - 1, h: tall * rnd.between(0.55, 1) })).sort((p, q) => q.h - p.h)
  for (const { a, h } of list) {
    const x0 = cx + a * spread * 0.28, bend = a * spread * rnd.between(0.6, 1.05), tone = rnd.between(-0.12, 0.12) - a * 0.1
    let x = x0, y = foot
    const n = Math.ceil(h)
    for (let i = 1; i <= n; i++) {
      const t = i / n
      const nx = x0 + bend * t ** 1.9, ny = foot - h * (t - 0.12 * t * t * Math.abs(a))
      g.stroke(x, y, nx, ny, (k, px, py) => shade(colours, 0.12 + 0.62 * t + tone, px, py), t < 0.45 ? 2 : 1)
      x = nx; y = ny
    }
  }
}

/**
 * Meadow grass for a field of vegetation (docs/vegetation.md): a band of thin upright blades with a ragged top, flat muted
 * colours, one pale pixel on every tip and a dark mat at the foot, which is the ground between the bands once a field is full.
 * It stands on the lower edge of its picture and has no shadow of its own. `colours` from dark to light: two for the mat, the
 * blades', the last one for the tips. `heads`: `stalks` stalks (their own ramp `stalk`) stand out of it with a loose spike of
 * that ramp; `tall` = how high the blades reach.
 */
export function meadowGrass(width, height, seed, colours, { tall = height - 2, heads = null, stalk = colours, stalks = 3, thin = 0.2 } = {}) {
  const g = new Art(width, height), rnd = random(seed), foot = height - 1
  const [deep, dark, ...body] = colours, tip = body.pop()
  // blocks of blades of about one height, some higher than others; towards the sides both the tops and the feet come in
  const edge = (x, w) => smooth(-1.5, w, Math.min(x, width - 1 - x) + (rnd() - 0.5) * 1.2)
  const mat = Math.round(Math.min(tall * 0.45, 8))
  for (let x = 0; x < width; x++) {
    const side = edge(x, width * 0.32), up = mat * (0.2 + 0.8 * side) * rnd.between(0.7, 1), down = (1 - side) * 3.6 + rnd() * 1.8
    for (let y = Math.round(foot - up); y <= foot - down; y++) g.px(x, y, shade([deep, dark], 0.35 + ((foot - y) / mat) * 0.3, x, y, 0.5))
  }
  for (let x = 0; x < width; x++) {
    if (rnd() < thin) continue
    const side = edge(x, width * 0.24)
    const low = foot - Math.round(1 + (1 - side) * 3.5 + rnd() * 3.5)
    const top = foot - Math.round(tall * clamp(0.42 + noise(x, seed * 7, 6, seed) * 0.75) * (0.45 + 0.55 * side) * rnd.between(0.72, 1))
    if (low - top < 3) continue
    const tone = rnd.between(-0.14, 0.14) + (noise(x, 3, 7, seed + 5) - 0.5) * 0.4
    for (let y = top; y <= low; y++) {
      const t = (low - y) / (low - top)
      g.px(x, y, t < 0.12 ? dark : body[Math.floor(clamp(0.3 + 0.5 * t + tone, 0, 0.99) * body.length)])
    }
    // the tip leans one pixel to a side, or stands
    const lean = rnd() < 0.5 ? (rnd() < 0.5 ? -1 : 1) : 0
    g.px(x + lean, lean ? top - 1 : top, tip)
  }
  if (heads) for (let i = 0; i < stalks; i++) {
    const x = Math.round(mix(2, width - 3, (i + rnd.between(0.1, 0.9)) / stalks)), y0 = Math.round(rnd.between(1, height * 0.36))
    const end = foot - Math.round(rnd.between(3, 7))
    for (let y = y0 + 1; y <= end; y++) g.px(x, y, stalk[Math.floor(clamp(0.95 - ((y - y0) / (end - y0)) * 0.6, 0, 0.99) * stalk.length)])
    const long = Math.round(rnd.between(6, 10))
    for (let k = 0; k < long; k++) {
      const c = heads[Math.floor(clamp(1 - k / long + rnd.between(-0.25, 0.2), 0, 0.99) * heads.length)]
      g.px(x + (k < 2 ? 0 : rnd.pick([-1, 0, 1])), y0 + k, c)
      if (k > 1 && rnd() < 0.55) g.px(x, y0 + k, c)
    }
  }
  return g
}

/** The dark ground under meadow grass: a low ragged patch that lies between the bands. `colours` = two, dark and less dark. */
export function undergrowth(width, height, seed, colours) {
  const g = new Art(width, height), rnd = random(seed), cx = (width - 1) / 2, cy = (height - 1) / 2
  for (let x = 0; x < width; x++) {
    // each column ends a little higher or lower than the next, so the rim is short grass, not a line
    const half = cy * Math.sqrt(Math.max(0, 1 - ((x - cx) / (cx + 0.5)) ** 2)), top = cy - half * rnd.between(0.65, 1), end = cy + half * rnd.between(0.75, 1)
    for (let y = Math.round(top); y <= end; y++) g.px(x, y, shade(colours, 0.2 + cloud(x, y * 2, 9, seed) * 0.7, x, y, 0.4))
  }
  return g
}

/** A clump of the same grass that stands alone, with its own soft shadow. */
export function tallGrass(width, height, seed, colours) {
  const g = new Art(width, height), band = meadowGrass(width - 2, height - 4, seed, colours, { tall: Math.round(height * 0.62), thin: 0.12 })
  g.contact(width / 2, height - 5, width * 0.46, 4)
  for (let y = 0; y < band.height; y++) for (let x = 0; x < band.width; x++) if (band.alpha(x, y)) g.px(x + 1, y + 1, band.data.subarray((y * band.width + x) * 4))
  return g
}

export function reeds(width, height, seed) {
  const g = new Art(width, height), rnd = random(seed)
  g.contact(width / 2, height - 3, width * 0.4, 3)
  blades(g, width / 2, height - 3, 20, height - 8, width * 0.42, REED, rnd)
  for (const u of [0.32, 0.54, 0.7]) {
    const x = Math.round(width * u), y = Math.round(height * rnd.between(0.08, 0.22))
    g.stroke(x, y + 8, mix(x, width / 2, 0.4), height - 4, (t, px, py) => shade(REED, 0.5 - t * 0.25, px, py))
    g.fill(x - 1, y, x + 1, y + 9, (px, py) => shade(BARK, 0.75 - (px - x + 1) * 0.2, px, py))
  }
  return g
}

export function fern(width, height, seed) {
  const g = new Art(width, height), rnd = random(seed), cx = width / 2, foot = height - 4
  g.contact(cx, foot, width * 0.42, 4)
  const fronds = 11
  for (const i of [0, 10, 1, 9, 2, 8, 3, 7, 4, 6, 5]) {
    const a = (i / (fronds - 1)) * 2 - 1
    const ex = cx + a * (width / 2 - 3), rise = (height - 9) * (1 - 0.55 * a * a) * rnd.between(0.85, 1)
    for (let s = 0; s <= 22; s++) {
      const t = s / 22
      const x = mix(cx, ex, t), y = foot - rise * Math.sin(t * Math.PI * 0.68) / Math.sin(Math.PI * 0.5)
      const leaf = 5.5 * Math.sin(Math.min(1, 0.15 + t * 0.9) * Math.PI) + 1
      const light = 0.22 + 0.55 * t - a * 0.14 + rnd.between(-0.05, 0.05)
      for (const side of [-1, 1]) g.stroke(x, y, x + (a >= 0 ? 0.5 : -0.5) * leaf, y + side * leaf * 0.7, (k, px, py) => shade(FERN, light + (side < 0 ? 0.12 : -0.1) - k * 0.1, px, py))
    }
  }
  return g
}

/** A clump of flowers in short grass. */
export function flowers(width, height, seed, petals) {
  const g = new Art(width, height), rnd = random(seed)
  g.contact(width / 2, height - 6, width * 0.44, 5, 0.3)
  for (let i = 0; i < width * 1.5; i++) {
    const x = rnd.between(3, width - 3), y = mix(height * 0.55, height - 3, Math.sqrt(rnd())), h = rnd.between(4, 9)
    g.stroke(x, y, x + rnd.between(-2, 2), y - h, (t, px, py) => shade(FERN, 0.15 + 0.6 * t, px, py))
  }
  const heads = Array.from({ length: Math.round(width * 0.42) }, () => [Math.round(rnd.between(3, width - 4)), Math.round(rnd.between(3, height * 0.72))]).sort((a, b) => a[1] - b[1])
  for (const [x, y] of heads) {
    if (rnd() < 0.5) g.stroke(x, y + 1, x, y + 6, (t, px, py) => shade(FERN, 0.4 - t * 0.3, px, py))
    const c = (t) => shade(petals, t, x, y, 0)
    if (rnd() < 0.62) {
      g.px(x, y - 1, c(0.95)); g.px(x - 1, y, c(0.85)); g.px(x + 1, y, c(0.6)); g.px(x, y + 1, c(0.4)); g.px(x, y, [236, 190, 84])
    } else { g.px(x, y, c(0.9)); g.px(x + 1, y, c(0.65)); g.px(x, y + 1, c(0.4)) }
  }
  return g
}

export { cloud, grain }
