// The Golden Forest's traveller: a hooded walker in a cloak, a sheet like the player's (32 x 48 frames; rows down, left, right, up;
// four steps each).
import { Art, clamp, grain, mix, ramp, shade } from './art.mjs'

const CLOAK = ramp('#1d0f0c', '#34190f', '#562815', '#7a3b1c', '#9c5527', '#bd7638')
const HOOD = ramp('#14160f', '#24291a', '#3a4327', '#556036', '#737e47', '#939c5c')
const SKIN = ramp('#5b3322', '#93593a', '#c98a5c', '#eab98a')
const LEATHER = ramp('#150e0a', '#2a1b11', '#46301d', '#6b4b2c', '#94703f')
const CLOTH = ramp('#191a20', '#2a2d35', '#424750', '#5f656c')
const STEEL = ramp('#33373c', '#6b7278', '#aab1b0', '#e4e4d6')

function frame(sheet, ox, oy, facing, step) {
  const g = new Art(32, 48)
  const stride = step === 1 ? 1 : step === 3 ? -1 : 0
  const bob = stride ? 1 : 0
  const side = facing === 'left' ? -1 : facing === 'right' ? 1 : 0
  const cx = 16
  // boots and legs
  const leg = (x, lift, near) => {
    g.fill(x - 2, 35, x + 1, 43 - lift, (px, py) => shade(CLOTH, 0.5 - (px - x) * 0.12 - (near ? 0 : 0.22), px, py))
    g.fill(x - 2, 40 - lift, x + 1 + (side > 0 ? 1 : 0), 45 - lift, (px, py) => shade(LEATHER, 0.62 - (px - x) * 0.1 - (py - 40 + lift) * 0.05 - (near ? 0 : 0.2), px, py))
    if (side < 0) g.px(x - 3, 45 - lift, shade(LEATHER, 0.5, x, 0))
  }
  if (side) { leg(cx + side * (stride * 4) , stride < 0 ? 1 : 0, false); leg(cx - side * (stride * 4), stride > 0 ? 1 : 0, true) }
  else { leg(cx - 3, stride > 0 ? 2 : 0, true); leg(cx + 4, stride < 0 ? 2 : 0, true) }
  // the cloak: a bell with folds that swings with the steps
  const sway = side ? -side * (stride ? 2 : 1) : stride * 0.8
  g.fill(4, 19 - bob, 28, 39, (x, y) => {
    const t = (y - 19 + bob) / (20 + bob)
    const half = mix(side ? 4.6 : 6, side ? 7 : 9.2, t ** 0.8), mid = cx + sway * t * t * (side ? 1.6 : 1.2)
    const u = (x - mid) / half
    if (Math.abs(u) > 1) return null
    if (y > 37 + Math.sin(x * 1.3 + step) * 1.4) return null
    const fold = Math.sin(u * 7 + t * 1.6 + facing.length) * 0.13 * (0.35 + t)
    return shade(CLOAK, 0.56 - u * 0.24 - t * 0.16 + fold + (t < 0.1 ? 0.12 : 0), x, y, 0.5)
  })
  if (facing === 'down') {
    // open in front: tunic, belt, strap
    g.fill(13, 22 - bob, 18, 36, (x, y) => (Math.abs(x - 15.5) <= 1 + (y - 22 + bob) * 0.12 ? shade(CLOTH, 0.62 - (x - 13) * 0.07 - (y - 22) * 0.012, x, y) : null))
    g.fill(13, 30 - bob, 18, 31 - bob, (x) => LEATHER[x === 15 || x === 16 ? 4 : 2])
    g.stroke(12, 21 - bob, 18, 29 - bob, (t, x, y) => shade(LEATHER, 0.7, x, y))
  }
  if (facing === 'up') {
    // a sword across the back
    g.stroke(10, 33 - bob, 21, 20 - bob, (t, x, y) => shade(LEATHER, 0.4 + t * 0.3, x, y), 2)
    g.stroke(21, 20 - bob, 23, 17 - bob, (t, x, y) => shade(STEEL, 0.9, x, y))
    g.stroke(20, 18 - bob, 24, 21 - bob, (t, x, y) => shade(STEEL, 0.6 + t * 0.2, x, y))
  }
  if (side) {
    // a satchel at the hip, a hand swinging
    g.fill(cx - side * 3 - 2, 28 - bob, cx - side * 3 + 3, 33 - bob, (x, y) => shade(LEATHER, 0.72 - (y - 28 + bob) * 0.08, x, y))
    g.stroke(cx - side * 2, 21 - bob, cx - side * 2, 28 - bob, (t, x, y) => shade(LEATHER, 0.6, x, y))
    g.fill(cx + side * (4 + stride) - 1, 30 - bob, cx + side * (4 + stride), 31 - bob, () => SKIN[2])
  }
  // scarf
  g.fill(10, 18 - bob, 22, 21 - bob, (x, y) => (Math.abs(x - cx) <= (side ? 5 : 6) - Math.abs(y - 19.5 + bob) * 0.6 ? shade(HOOD, 0.74 - (x - 10) * 0.035 - (y - 18 + bob) * 0.1, x, y, 0.4) : null))
  // the hood
  const hx = cx + side * 0.6, hy = 12.5 - bob
  g.fill(7, 3 - bob, 25, 20 - bob, (x, y) => {
    const u = (x - hx) / 7, v = (y - hy) / 7.6
    const peak = side && (x - hx) * -side > 3 && y > hy - 4 && y < hy + 4 ? 0.14 : 0
    if (Math.hypot(u, v) > 1 + peak) return null
    return shade(HOOD, 0.6 - u * 0.26 - v * 0.26 + (grain(x, y, 2) - 0.5) * 0.06, x, y, 0.5)
  })
  if (facing !== 'up') {
    const fx = side ? hx + side * 3.2 : hx, fw = side ? 3.4 : 4.6
    g.fill(8, 8 - bob, 24, 19 - bob, (x, y) => {
      const u = (x - fx) / fw, v = (y - hy - 1.6) / 4.9
      if (Math.hypot(u, v) > 1) return null
      if (v < -0.45 || Math.hypot(u, v) > 0.86) return HOOD[0]
      return shade(SKIN, clamp(0.72 - u * 0.16 - Math.max(0, -v) * 0.6 - Math.max(0, v - 0.5) * 0.3), x, y, 0.3)
    })
    const ey = Math.round(hy + 1.6)
    for (const ex of side ? [Math.round(fx + side)] : [14, 18]) { g.px(ex, ey, [28, 18, 14]); g.px(ex, ey + 1, [46, 28, 20]) }
    if (!side) g.stroke(13, ey - 2, 19, ey - 2, () => [92, 52, 28])
  }
  g.rim([16, 10, 8], 0.7)
  for (let y = 0; y < 48; y++) for (let x = 0; x < 32; x++) {
    const i = (y * 32 + x) * 4
    if (g.data[i + 3]) sheet.px(ox + x, oy + y, [g.data[i], g.data[i + 1], g.data[i + 2]])
  }
}

export function traveller() {
  const sheet = new Art(128, 192)
  for (const [row, facing] of ['down', 'left', 'right', 'up'].entries()) for (let step = 0; step < 4; step++) frame(sheet, step * 32, row * 48, facing, step)
  return sheet
}
