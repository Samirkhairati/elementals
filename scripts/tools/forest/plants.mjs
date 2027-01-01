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

/** Every strand of grass is this many map pixels wide: one pixel of a character 14 pixels across, as in the references. */
const STRAND = 2

/** The picture with every pixel `STRAND` x `STRAND` big: strands are drawn one pixel wide, so they all end up the same width. */
function strands(small) {
  const g = new Art(small.width * STRAND, small.height * STRAND)
  for (let y = 0; y < small.height; y++) for (let x = 0; x < small.width; x++) {
    const a = small.alpha(x, y)
    if (!a) continue
    const i = (y * small.width + x) * 4, c = [small.data[i], small.data[i + 1], small.data[i + 2]]
    for (let dy = 0; dy < STRAND; dy++) for (let dx = 0; dx < STRAND; dx++) g.px(x * STRAND + dx, y * STRAND + dy, c)
  }
  return g
}

/**
 * One strand straight up from (x, foot), `tall` high, in the flat colours `body` (dark at the foot). `bend` leans its top over,
 * that many steps (the sign = the side), in the pale `tip` colour; an upright one only gets a slightly lighter end.
 * `root` (0-1): how light it is at the foot at least.
 */
function strand(g, x, foot, tall, bend, body, tip, tone, root = 0) {
  const reach = Math.abs(bend), side = Math.sign(bend)
  const straight = tall - reach
  for (let k = 0; k < straight; k++) {
    const t = k / Math.max(1, straight - 1)
    g.px(x, foot - k, body[Math.floor(clamp(0.1 + 0.9 * t ** 1.4 + tone, root, 0.99) * body.length)])
  }
  for (let k = 1; k <= reach; k++) g.px(x + side * k, foot - straight - k + 1, tip)
}

/**
 * Meadow grass for a field of a Scatter node (docs/scatter.md): upright strands, all of one width, with a ragged top; some of them
 * bend over at the tip, which is pale. Only strands: the ground shows between them, and there is no mat or shadow at the foot. It
 * stands on the lower edge of its picture. `cols` x `rows` are strands, not map pixels (`STRAND`). `colours` from dark to light: the
 * strands', the last one for the tips. `bent`: the share that bends, `thin`: the share of gaps between them, `run`: how many stand
 * side by side at most, `tall`: how high they reach. Close ones are
 * lighter and darker in turn, down to the foot, so each still shows. `heads`: `stalks` stalks (their own ramp `stalk`) stand out of it
 * with a loose spike of that ramp.
 */
export function meadowGrass(cols, rows, seed, colours, { tall = rows - 1, heads = null, stalk = colours, stalks = 2, thin = 0.1, run = 7, bent = 0.3 } = {}) {
  const g = new Art(cols, rows), rnd = random(seed), foot = rows - 1
  const body = [...colours], tip = body.pop()
  const list = []
  const close = run > 3
  let before = 0
  for (let x = 1; x < cols - 1; x++) {
    if (before >= run || rnd() < thin) {
      before = 0
      continue
    }
    before++
    // lower towards the sides; neighbours differ, so the top is ragged
    const side = smooth(0, 3.5, Math.min(x, cols - 1 - x) + rnd() * 2)
    const high = Math.round(tall * (0.66 + 0.34 * side) * (before % 2 ? rnd.between(0.72, 1) : rnd.between(0.4, 0.75)))
    const low = foot - Math.round((1 - side) * 1.4 + rnd() * (close ? 2.6 : 1.4))
    list.push({ x, low, high: Math.max(3, high), over: 0, tone: close && before % 2 === 0 ? rnd.between(-0.42, -0.2) : rnd.between(-0.2, 0.06), root: close && before % 2 ? 0.3 : 0 })
  }
  // the higher strands bend, a share of them, mostly to one side; never two beside each other
  const order = list.map((strand) => ({ strand, pick: strand.high + rnd() * tall * 0.6 })).sort((p, q) => q.pick - p.pick)
  let left = Math.round(list.length * bent)
  for (const { strand: s } of order) {
    if (left === 0) break
    if (s.high < 4 || list.some((o) => o.over && Math.abs(o.x - s.x) < 2)) continue
    s.over = (rnd() < 0.6 ? 2 : 1) * (rnd() < 0.8 ? 1 : -1)
    left--
  }
  // the bent tips last: they lie over the strands beside them
  for (const s of list) strand(g, s.x, s.low, s.high, 0, body, tip, s.tone, s.root)
  for (const s of list) if (s.over) strand(g, s.x, s.low, s.high + Math.abs(s.over), s.over, body, tip, s.tone, s.root)
  if (heads) for (let i = 0; i < stalks; i++) {
    const x = Math.round(mix(2, cols - 3, (i + rnd.between(0.35, 0.65)) / stalks)), y0 = Math.round(rnd.between(0, rows * 0.22) + (i % 2) * 2)
    const end = foot - Math.round(rnd.between(1, 3))
    for (let y = y0 + 1; y <= end; y++) g.px(x, y, stalk[Math.floor(clamp(0.95 - ((y - y0) / (end - y0)) * 0.6, 0, 0.99) * stalk.length)])
    const long = Math.round(rnd.between(3, 5))
    for (let k = 0; k < long; k++) {
      const c = heads[Math.floor(clamp(1 - k / long + rnd.between(-0.25, 0.2), 0, 0.99) * heads.length)]
      g.px(x, y0 + k, c)
      if (k > 0) g.px(x + (k % 2 ? 1 : -1), y0 + k, heads[Math.floor(clamp(0.8 - k / long, 0, 0.99) * heads.length)])
    }
  }
  return strands(g)
}

/** A clump of grass that stands alone (`cols` x `rows` strands): the middle ones higher, darker towards the root, some bent over. */
export function tallGrass(cols, rows, seed, colours) {
  const g = new Art(cols, rows), rnd = random(seed), body = [...colours], tip = body.pop(), list = []
  let before = 0
  for (let x = 2; x < cols - 2; x++) {
    if (before >= 2 || rnd() < 0.2) {
      before = 0
      continue
    }
    before++
    const arch = Math.sin(Math.PI * clamp(0.14 + (x / (cols - 1)) * 0.72))
    const tall = Math.max(4, Math.round((rows - 4) * (0.35 + 0.65 * arch) * (before % 2 ? rnd.between(0.75, 1) : rnd.between(0.45, 0.75))))
    const over = rnd() < 0.34 ? (rnd() < 0.6 ? 2 : 1) * (x > cols / 2 || rnd() < 0.3 ? 1 : -1) : 0
    list.push({ x, low: rows - 1 - Math.round((1 - arch) * 2 + rnd() * 0.9), tall, over, tone: rnd.between(-0.14, 0.14) })
  }
  for (const s of list) strand(g, s.x, s.low, s.tall, 0, body, tip, s.tone)
  for (const s of list) if (s.over) strand(g, s.x, s.low, s.tall + Math.abs(s.over), s.over, body, tip, s.tone)
  return strands(g)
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
