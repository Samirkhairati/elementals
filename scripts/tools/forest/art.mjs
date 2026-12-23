// A small painting kit for the forest art (../draw-forest.mjs): a picture with soft blending, colour ramps with ordered
// dithering, noise and repeatable random numbers. Everything is drawn from a seed, so a run gives the same files every time.

/** Repeatable random numbers in 0..1. */
export function random(seed) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  next.between = (lo, hi) => lo + (hi - lo) * next()
  next.pick = (list) => list[Math.floor(next() * list.length)]
  return next
}

export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
export const mix = (a, b, t) => a + (b - a) * t
export const smooth = (lo, hi, v) => { const t = clamp((v - lo) / (hi - lo)); return t * t * (3 - 2 * t) }

const hash = (x, y, salt) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
export const grain = hash

/** Smooth noise in 0..1; `size` = pixels per bump. */
export function noise(x, y, size, salt = 0) {
  const u = x / size, v = y / size, i = Math.floor(u), j = Math.floor(v)
  const fx = u - i, fy = v - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
  return mix(mix(hash(i, j, salt), hash(i + 1, j, salt), sx), mix(hash(i, j + 1, salt), hash(i + 1, j + 1, salt), sx), sy)
}
/** Layered noise in 0..1. */
export const cloud = (x, y, size, salt = 0) => (noise(x, y, size, salt) * 4 + noise(x, y, size / 2, salt + 1) * 2 + noise(x, y, size / 4, salt + 2)) / 7

const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16))
/** Colours from dark to light. */
export const ramp = (...colours) => colours.map(hex)

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
/** The colour of `ramp` at brightness t (0 dark, 1 light); in between two colours the pixels alternate. `soft` = how much. */
export function shade(r, t, x, y, soft = 0.7) {
  const d = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5
  return r[clamp(Math.floor(clamp(t) * r.length + d * soft), 0, r.length - 1)]
}

export class Art {
  constructor(width, height) {
    this.width = width
    this.height = height
    this.data = new Uint8Array(width * height * 4)
  }
  alpha(x, y) {
    x = Math.round(x); y = Math.round(y)
    return x < 0 || y < 0 || x >= this.width || y >= this.height ? 0 : this.data[(y * this.width + x) * 4 + 3]
  }
  px(x, y, c, a = 1) {
    x = Math.round(x); y = Math.round(y)
    if (x < 0 || y < 0 || x >= this.width || y >= this.height || a <= 0) return
    const i = (y * this.width + x) * 4, d = this.data
    if (a >= 1) { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; return }
    const under = d[i + 3] / 255, out = a + under * (1 - a)
    for (let k = 0; k < 3; k++) d[i + k] = Math.round((c[k] * a + d[i + k] * under * (1 - a)) / out)
    d[i + 3] = Math.round(out * 255)
  }
  /** A stroke from (x0, y0) to (x1, y1); `colour(t, x, y)` along it, `w` pixels wide. */
  stroke(x0, y0, x1, y1, colour, w = 1) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))))
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = Math.round(mix(x0, x1, t)), y = Math.round(mix(y0, y1, t))
      for (let k = 0; k < w; k++) this.px(x + k, y, colour(t, x + k, y))
    }
  }
  /** Every pixel for which `paint(x, y)` gives a colour. */
  fill(x0, y0, x1, y1, paint) {
    for (let y = Math.floor(y0); y <= y1; y++) for (let x = Math.floor(x0); x <= x1; x++) { const c = paint(x, y); if (c) this.px(x, y, c) }
  }
  /** The soft dark spot under something standing at (cx, cy). Drawn first; too faint to count as the thing's outline. */
  contact(cx, cy, rx, ry, strength = 0.42) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry)
      if (d < 1) this.px(x, y, [16, 18, 14], strength * (1 - d * d))
    }
  }
  /** A dark line around what is drawn (only on the solid pixels' own rim), so things stand out from the grass. */
  rim(colour, a = 0.55) {
    const solid = (x, y) => this.alpha(x, y) > 200
    const edge = []
    for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) if (solid(x, y) && (!solid(x + 1, y) || !solid(x, y + 1) || !solid(x - 1, y))) edge.push([x, y])
    for (const [x, y] of edge) this.px(x, y, colour, a)
  }
}
