// The forest floor as one painting (the map is an example of what pictures can do; its trees and props are single pictures):
// grass blade by blade, the cobbled path, the stream lying lower than the grass. The water's surface is a picture of its own, so
// a shader can make it move.
import { Art, clamp, cloud, grain, mix, noise, ramp, random, shade, smooth } from './art.mjs'
import { HEIGHT, WIDTH, pathAt, streamAt } from './layout.mjs'

const GRASS = ramp('#1d2612', '#2b3718', '#3d4a1f', '#525d27', '#697130', '#83873a', '#a09d49', '#bfb55d')
const MOSSY = ramp('#17241a', '#22341f', '#304626', '#42592c', '#577036', '#728743', '#929d52', '#b2b265')
const STRAW = ramp('#2b2413', '#40351a', '#5a4b23', '#77632d', '#947c39', '#b09549', '#c9ae5e', '#dfc878')
const EARTH = ramp('#1c140d', '#2c2015', '#40301f', '#56412a', '#6d5437', '#866a47')
const COBBLE = ramp('#28221b', '#3c342a', '#51483b', '#675d4d', '#7d7260', '#958974', '#aca08a')
const WATER = ramp('#0f2c33', '#153c43', '#1d4f55', '#2a666a', '#3c8080', '#5b9d97', '#8fc0b2')
const FLOWERS = [ramp('#a59f84', '#efe8cc'), ramp('#a55a1c', '#eea03a'), ramp('#56608f', '#9fb0d8')]

const grassTone = (x, y) => 0.36 + (cloud(x, y, 150, 3) - 0.5) * 0.56 + (cloud(x, y, 34, 7) - 0.5) * 0.34

/** The stones of the path: rows of rounded setts, every one a little different. */
function cobble(x, y) {
  const wx = x + (noise(x, y, 40, 21) - 0.5) * 16, wy = y + (noise(x, y, 40, 22) - 0.5) * 16
  const row = Math.floor(wy / 9.5)
  let d1 = 99, d2 = 99, id = [0, 0], at = [0, 0]
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const r = row + j, s = (r & 1) * 8 + grain(r, 3, 5) * 6, c = Math.floor((wx - s) / 15) + i
    const cx = (c + 0.5 + (grain(c, r, 11) - 0.5) * 0.42) * 15 + s, cy = (r + 0.5 + (grain(c, r, 12) - 0.5) * 0.3) * 9.5
    const d = Math.hypot((wx - cx) / 1.55, wy - cy)
    if (d < d1) { d2 = d1; d1 = d; id = [c, r]; at = [wx - cx, wy - cy] } else if (d < d2) d2 = d
  }
  return { gap: d2 - d1, id, at }
}

export function paintGround() {
  const ground = new Art(WIDTH, HEIGHT), water = new Art(WIDTH, HEIGHT), rnd = random(20)
  const stream = new Float32Array(WIDTH * HEIGHT), path = new Float32Array(WIDTH * HEIGHT)
  for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) { stream[y * WIDTH + x] = streamAt(x, y); path[y * WIDTH + x] = pathAt(x, y) }
  const at = (field, x, y) => field[clamp(Math.round(y), 0, HEIGHT - 1) * WIDTH + clamp(Math.round(x), 0, WIDTH - 1)]

  // earth, path and stream bed
  for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) {
    const p = path[y * WIDTH + x], s = stream[y * WIDTH + x]
    let c = shade(GRASS, grassTone(x, y) - 0.12, x, y)
    if (p < 7) {
      const { gap, id, at: [u, v] } = cobble(x, y)
      // stones thin out toward the edge
      const there = grain(id[0], id[1], 31) > smooth(-15, 5, p)
      const worn = cloud(x, y, 60, 33)
      if (there && gap > 1.5) {
        const tone = 0.44 + (grain(id[0], id[1], 13) - 0.5) * 0.3 + (worn - 0.5) * 0.4 - u * 0.018 - v * 0.045 + (grain(x, y, 2) - 0.5) * 0.07
        c = shade(COBBLE, tone + (gap < 2.6 ? (u + v < 0 ? 0.12 : -0.16) : 0), x, y)
      } else c = shade(EARTH, (there ? 0.17 : 0.46) + (worn - 0.5) * 0.5 + (grain(x, y, 4) - 0.5) * 0.14, x, y)
    }
    if (s < 0) {
      // the far bank: how far up the grass edge is
      let wall = 0
      while (wall < 13 && at(stream, x, y - wall) < 0) wall++
      if (wall < 11) c = shade(EARTH, 0.34 - wall * 0.022 + (noise(x * 1.3, y * 0.6, 4, 8) - 0.5) * 0.5 + (wall < 2 ? 0.2 : 0), x, y)
      else {
        const deep = smooth(-4, -30, s)
        const drift = Math.sin((x * 0.3 + y) * 0.21 + noise(x, y, 30, 5) * 9)
        let t = 0.52 - deep * 0.34 + (cloud(x, y, 40, 6) - 0.5) * 0.22
        if (drift > 0.93 && noise(x, y * 3, 14, 9) > 0.45) t += 0.2
        if (wall < 13) t -= 0.22
        if (s > -3.2) t += 0.24
        water.px(x, y, shade(WATER, t, x, y), 1)
        c = shade(WATER, t, x, y)
      }
    }
    ground.px(x, y, c)
  }

  // pebbles along the water and on the path's edge
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * WIDTH, y = rnd() * HEIGHT, s = at(stream, x, y), p = at(path, x, y)
    if (!((s > 0 && s < 9) || (p > -8 && p < 6 && s > 4))) continue
    const r = rnd.between(1, 2.8), tone = rnd.between(0.35, 0.8)
    ground.fill(x - r, y - r * 0.7, x + r, y + r * 0.7, (px, py) => (Math.hypot((px - x) / r, (py - y) / (r * 0.7)) > 1 ? null : shade(COBBLE, tone - (px - x) * 0.08 - (py - y) * 0.14, px, py)))
  }

  // grass, from the back to the front
  const perRow = Math.round(WIDTH / 9)
  for (let y = 0; y < HEIGHT + 6; y++) for (let k = 0; k < perRow; k++) {
    const x = rnd() * WIDTH, s = at(stream, x, y), p = at(path, x, y)
    if (s < 1) continue
    // tufts creep over the path's edge
    if (p < 5 && rnd() > smooth(-11, 5, p) * 0.9 + 0.012) continue
    const wild = cloud(x, y, 90, 15), dry = cloud(x, y, 110, 25)
    const colours = dry + rnd.between(-0.13, 0.13) > 0.63 ? STRAW : wild + rnd.between(-0.16, 0.16) > 0.52 ? MOSSY : GRASS
    const tall = clamp((noise(x, y, 44, 17) - 0.42) * 2.4)
    const h = rnd.between(3, 5.5) + tall * rnd.between(2, 7) + (s < 8 ? rnd.between(0, 4) : 0)
    const tone = grassTone(x, y) + rnd.between(-0.13, 0.13), lean = rnd.between(-0.5, 0.42) * h
    ground.stroke(x, y, x + lean, y - h, (t, px, py) => shade(colours, tone - 0.2 + 0.42 * t, px, py))
  }

  // small flowers in drifts
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * WIDTH, y = rnd() * HEIGHT
    const kind = Math.floor(noise(x, y, 210, 71) * 2.99)
    if (cloud(x, y, 46, 61) < 0.62 || at(stream, x, y) < 6 || at(path, x, y) < 6) continue
    const c = FLOWERS[kind]
    ground.px(x, y, c[1]); ground.px(x + 1, y, c[1]); ground.px(x, y + 1, c[0])
    if (rnd() < 0.4) ground.px(x, y - 1, c[1])
  }
  // the near bank's grass hangs over the water: the surface picture gives way to it
  for (let i = 0; i < WIDTH * HEIGHT; i++) if (water.data[i * 4 + 3] && [0, 1, 2].some((k) => water.data[i * 4 + k] !== ground.data[i * 4 + k])) water.data[i * 4 + 3] = 0
  return { ground, water }
}

/** A lily pad cluster for the calm parts. */
export function lilies(seed) {
  const g = new Art(44, 24), rnd = random(seed), PAD = ramp('#16301f', '#27492a', '#406a35', '#6b8f46', '#94ab5a')
  for (const [x, y, r] of [[12, 13, 8], [28, 9, 7], [33, 17, 6]]) {
    const cut = rnd() * 6.28
    g.fill(x - r, y - r * 0.55, x + r, y + r * 0.55 + 1, (px, py) => {
      const u = (px - x) / r, v = (py - y) / (r * 0.55), d = Math.hypot(u, v)
      if (Math.abs(((Math.atan2(v, u) - cut + 9.42) % 6.28) - 3.14) < 0.28 && d > 0.2) return null
      return d <= 1 ? shade(PAD, 0.62 - u * 0.2 - v * 0.2 + (d > 0.82 ? 0.18 : 0), px, py) : v > 0 && Math.hypot(u, (py - y - 1) / (r * 0.55)) <= 1 ? [14, 34, 36] : null
    })
  }
  for (const [dx, dy, t] of [[0, -3, 1], [-2, -2, 0.9], [2, -2, 0.8], [-1, 0, 0.7], [1, 0, 0.6], [0, -1, 1], [-3, -1, 0.6], [3, -1, 0.5]]) g.px(28 + dx, 8 + dy, [mix(180, 252, t), mix(130, 226, t), mix(150, 228, t)])
  g.px(28, 7, [244, 200, 90])
  return g
}
