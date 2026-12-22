// The isle's animated things and HUD: character sheets, object sheets (with their CharacterDefs) and icons.
//   node scripts/art/isle/actors.mjs [--force]
import fs from 'node:fs'
import path from 'node:path'
import { Canvas, P, REPO, guard, hash, mod } from './draw.mjs'
import { logs } from './props.mjs'

const GFX = path.join(REPO, 'project/graphics')
const DEFS = path.join(REPO, 'project/database/characters')
export const sheets = {}
export const icons = {}
const W = P.wood

function sheet(name, fw, fh, cols, rows, draw) {
  const c = new Canvas(fw * cols, fh * rows)
  const frames = []
  for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) {
    const f = new Canvas(fw, fh)
    draw(f, i, r)
    frames.push(f)
    c.blit(f, i * fw, r * fh)
  }
  return { c, frames, fw, fh }
}

// ---------------------------------------------------------------- characters (32 px wide; rows down, left, right, up)
const FACINGS = ['down', 'left', 'right', 'up']
/** The keeper: a lantern keeper in a mustard raincoat and a wide hat. */
function keeper(c, frame, facing) {
  const coat = ['#5e3a34', '#8e5a30', '#bd8330', '#e2ad3c', '#f7d466']
  const hat = ['#241c3c', '#33335a', '#48567a', '#667f94']
  const step = frame === 1 ? -1 : frame === 3 ? 1 : 0
  const bob = step ? 1 : 0
  const side = facing === 'left' || facing === 'right'
  const boot = (x, lift) => { c.rect(x, 38 - lift, 5, 6, W[1]); c.rect(x, 42 - lift, 6, 4, W[0]); c.rect(x, 38 - lift, 5, 1, W[3]) }
  if (side) {
    boot(11 - (step ? 3 : -1), step < 0 ? 2 : 0); boot(16 + (step ? 2 : 0), step > 0 ? 2 : 0)
    c.poly([[13, 24 + bob], [21, 24 + bob], [23, 40 + bob], [10, 40 + bob]], (x) => coat[x < 14 ? 3 : x > 19 ? 1 : 2])
    const swing = step * 3
    c.line(17, 26 + bob, 16 + swing, 33 + bob, coat[1], 5); c.line(16, 26 + bob, 15 + swing, 32 + bob, coat[3], 3)
    c.rect(14 + swing, 34 + bob, 3, 3, P.skin[2])
    c.rect(20, 29 + bob, 5, 8, P.wall[1]); c.rect(20, 29 + bob, 5, 2, P.wall[3])
    c.ellipse(15, 18 + bob, 5.5, 6, P.skin[2]); c.rect(8, 18 + bob, 3, 3, P.skin[2]); c.set(12, 17 + bob, P.ink); c.set(12, 18 + bob, P.ink)
    c.rect(17, 15 + bob, 5, 9, P.earth[2]); c.rect(10, 22 + bob, 8, 3, P.white[1])
  } else {
    boot(9, step < 0 ? 2 : 0); boot(18, step > 0 ? 2 : 0)
    c.poly([[11, 24 + bob], [21, 24 + bob], [25, 40 + bob], [7, 40 + bob]], (x) => coat[x < 12 ? 3 : x > 20 ? 1 : 2])
    for (const [x, dir] of [[8, 1], [23, -1]]) {
      const lift = step === dir ? 2 : 0
      c.line(x + (x < 16 ? 2 : -1), 26 + bob, x, 33 + bob - lift, coat[x < 16 ? 3 : 1], 4)
      c.rect(x - 1, 34 + bob - lift, 3, 3, P.skin[2])
    }
    if (facing === 'down') {
      c.ellipse(16, 19 + bob, 6, 6, P.skin[2])
      c.rect(10, 15 + bob, 2, 7, P.earth[2]); c.rect(20, 15 + bob, 2, 7, P.earth[2])
      c.rect(13, 18 + bob, 1, 2, P.ink); c.rect(18, 18 + bob, 1, 2, P.ink)
      c.rect(12, 22 + bob, 8, 3, P.white[1]); c.rect(14, 22 + bob, 4, 1, P.earth[2])
      c.rect(15, 27 + bob, 2, 12, coat[1]); for (const y of [29, 33, 37]) c.rect(17, y + bob, 1, 1, coat[4])
      c.line(10, 26 + bob, 22, 37 + bob, W[1], 2); c.rect(20, 34 + bob, 5, 6, P.wall[1]); c.rect(20, 34 + bob, 5, 2, P.wall[3])
    } else {
      c.ellipse(16, 19 + bob, 6, 6, P.earth[2]); c.ellipse(16, 17 + bob, 5, 3, P.earth[3])
      c.rect(10, 27 + bob, 12, 10, P.wall[1]); c.rect(10, 27 + bob, 12, 3, P.wall[3]); c.rect(15, 31 + bob, 2, 3, P.gold[2])
    }
  }
  const y = bob + (side ? -1 : 0)
  c.ellipse(16, 14.5 + y, side ? 10 : 11.5, 3.6, (nx, ny) => hat[ny < -0.2 ? 2 : 1])
  c.ellipse(16, 10 + y, 7, 6.5, (nx, ny) => hat[nx < -0.3 ? 3 : nx > 0.4 ? 1 : 2])
  c.rect(10, 12 + y, 12, 2, P.red[2]); c.rect(10, 12 + y, 4, 1, P.red[3])
  c.outline()
}
/** The companion: a small pale fox. */
function fox(c, frame, facing) {
  const fur = ['#6a6488', '#a9a4c0', '#d9d6e2', '#f6f4f4']
  const step = frame === 1 ? -1 : frame === 3 ? 1 : 0
  const y = step ? 1 : 0
  const paw = (x, lift) => c.rect(x, 26 - lift, 3, 4, fur[1])
  const ear = (x, lean) => { c.poly([[x - 3, 12 + y], [x + lean, 3 + y], [x + 3, 12 + y]], fur[2]); c.poly([[x - 1, 11 + y], [x + lean, 6 + y], [x + 1, 11 + y]], P.red[3]) }
  if (facing === 'left' || facing === 'right') {
    c.ball(25, 16 + y - step, 6, 8, fur, { rough: 0.3 }); c.ellipse(26, 10 + y - step, 3, 3, fur[3])
    paw(10 - step * 2, step < 0 ? 2 : 0); paw(15 + step, 0); paw(19 - step, 0); paw(22 + step * 2, step > 0 ? 2 : 0)
    c.ball(18, 21 + y, 9, 6, fur, { rough: 0.3 })
    ear(9, -1); ear(15, 1)
    c.ball(11, 15 + y, 7, 6.5, fur, { rough: 0.2 }); c.rect(2, 16 + y, 5, 3, fur[3]); c.rect(2, 16 + y, 2, 2, P.ink); c.rect(8, 13 + y, 2, 3, P.ink)
  } else {
    if (facing === 'down') { c.ball(23, 19 + y, 5, 8, fur, { rough: 0.3 }); c.ellipse(24, 13 + y, 3, 3, fur[3]) }
    paw(10, step < 0 ? 2 : 0); paw(19, step > 0 ? 2 : 0)
    c.ball(16, 22 + y, 7.5, 6, fur, { rough: 0.3 })
    ear(10, -2); ear(22, 2)
    c.ball(16, 15 + y, 8.5, 7, fur, { rough: 0.2 })
    if (facing === 'down') {
      c.rect(11, 14 + y, 2, 3, P.ink); c.rect(19, 14 + y, 2, 3, P.ink); c.set(11, 14 + y, P.white[4]); c.set(19, 14 + y, P.white[4])
      c.ellipse(16, 19 + y, 3.5, 2.5, fur[3]); c.rect(15, 18 + y, 2, 2, P.ink)
    } else {
      c.ball(16, 23 + y - step, 5, 7, fur, { rough: 0.3 }); c.ellipse(16, 18 + y - step, 3, 3, fur[3])
    }
  }
  c.outline()
}
/** `draw` is never asked for 'right': that row is 'left' mirrored. */
const walk = (name, fw, fh, draw) => {
  sheets[`characters/${name}`] = { ...sheet(name, fw, fh, 4, 4, (f, i, r) => {
    if (FACINGS[r] !== 'right') return draw(f, i, FACINGS[r])
    const left = new Canvas(fw, fh)
    draw(left, i, 'left')
    f.blit(left, 0, 0, { flip: true })
  }), walk: true }
}
walk('isle-keeper', 32, 48, keeper)
walk('isle-fox', 32, 32, fox)

/** An old angler dozing against a crate; two frames of breathing. */
sheets['characters/isle-angler'] = sheet('isle-angler', 32, 48, 2, 1, (c, i) => {
  const y = i
  const teal = ['#243a52', '#2f5a6a', '#3f8080', '#66a89a']
  c.rect(4, 26, 14, 18, W[2]); c.rect(4, 26, 14, 3, W[4]); c.line(4, 29, 17, 43, W[1], 2); c.rect(4, 41, 14, 3, W[1])
  c.poly([[11, 24 + y], [22, 24 + y], [25, 39], [9, 39]], (x) => teal[x < 13 ? 3 : x > 20 ? 1 : 2])
  c.line(12, 40, 25, 41, W[1], 6); c.rect(24, 38, 6, 7, W[0]); c.rect(24, 38, 6, 2, W[3])
  c.line(20, 27 + y, 23, 35 + y, teal[1], 4); c.rect(22, 36 + y, 3, 3, P.skin[2])
  c.ellipse(17, 18 + y, 6, 6, P.skin[2]); c.rect(14, 18 + y, 3, 1, P.ink); c.rect(20, 18 + y, 3, 1, P.ink)
  c.poly([[11, 20 + y], [24, 20 + y], [21, 29 + y], [15, 30 + y]], P.white[2]); c.rect(15, 21 + y, 7, 1, P.white[0])
  c.ellipse(16, 13 + y, 8, 5, teal[2]); c.rect(8, 14 + y, 17, 3, teal[1]); c.rect(12, 9 + y, 6, 2, teal[3])
  c.line(24, 36, 30, 4, P.dry[0]); c.line(30, 4, 30, 22, P.white[1])
  c.outline()
})

// ---------------------------------------------------------------- objects
const object = (name, fw, fh, frames, draw, fps = 6) => { sheets[`objects/${name}`] = { ...sheet(name, fw, fh, frames, 1, (f, i) => draw(f, i)), fps } }

/** A brass moth-lamp on three legs, its glass breathing light. */
object('isle-moth-lantern', 56, 72, 4, (c, i) => {
  const brass = [P.gold[0], P.gold[1], P.gold[2], P.gold[3]]
  const glow = [2, 3, 5, 3][i]
  c.ellipse(28, 26, 17 + glow, 19 + glow, P.gold[4], 34); c.ellipse(28, 26, 13 + glow / 2, 15 + glow / 2, P.gold[4], 44)
  // glass wings
  const flap = [0, 1, 2, 1][i]
  for (const d of [-1, 1]) {
    c.poly([[28 + d * 10, 26], [28 + d * 26, 14 - flap], [28 + d * 24, 28], [28 + d * 11, 34]], P.gold[3], 235)
    c.poly([[28 + d * 10, 36], [28 + d * 23, 33 + flap], [28 + d * 19, 44], [28 + d * 9, 42]], P.gold[2], 235)
    c.line(28 + d * 10, 28, 28 + d * 24, 16 - flap, P.gold[5]); c.line(28 + d * 10, 37, 28 + d * 21, 35 + flap, P.gold[4])
  }
  // legs and foot
  c.line(22, 50, 14, 66, brass[0], 4); c.line(34, 50, 42, 66, brass[0], 4); c.line(28, 50, 28, 66, brass[1], 4)
  c.ellipse(28, 66, 17, 4, brass[1]); c.ellipse(28, 65, 15, 2.5, brass[2])
  c.rect(19, 42, 18, 9, brass[1]); c.rect(19, 42, 18, 2, brass[3]); c.rect(24, 45, 8, 4, P.ink); c.rect(26, 46, 4, 2, P.gold[3 + (i === 2 ? 1 : 0)])
  // the glass and its cap
  c.ellipse(28, 26, 11, 15, (nx, ny) => {
    const r = Math.hypot(nx, ny * 1.1)
    return r < 0.3 + glow * 0.04 ? P.gold[5] : r < 0.62 + glow * 0.03 ? P.gold[4] : nx < -0.5 ? P.gold[4] : P.gold[3]
  })
  c.rect(27, 14, 2, 27, brass[1], 190)
  c.rect(20, 9, 16, 4, brass[2]); c.rect(20, 9, 16, 1, brass[3]); c.ellipse(28, 8, 5, 3, brass[1]); c.rect(27, 2, 2, 5, brass[2])
  for (const d of [-1, 1]) c.line(28 + d * 3, 4, 28 + d * 8, 0, brass[1])
  c.outline('#4a2030')
}, 5)

/** A snapper: a hollow stump with thorns for a crown and a wide hungry mouth. */
function snapper(cap) {
  return (c, i) => {
    const bob = [0, 1, 2, 1][i], open = [5, 7, 9, 7][i]
    const top = 12 + bob
    c.ball(10, 38, 5, 4, cap.slice(0, 3)); c.ball(30, 38, 5, 4, cap.slice(0, 3))
    c.poly([[8, top + 4], [32, top + 4], [35, 38], [5, 38]], (x) => W[x < 11 ? 4 : x < 19 ? 3 : x < 29 ? 2 : 1])
    for (const x of [12, 19, 27]) c.line(x, top + 6, x - 1, top + 9, W[1])
    for (const [x, h] of [[9, 6], [15, 9], [22, 7], [28, 10], [33, 5]]) {
      c.poly([[x - 3, top + 2], [x, top - h], [x + 3, top + 2]], P.white[2]); c.line(x + 1, top - h + 2, x + 2, top + 1, P.white[0])
    }
    c.ellipse(20, top + 3, 14, 5, (nx, ny) => cap[ny < -0.3 ? 3 : nx > 0.4 ? 1 : 2])
    for (const x of [13, 27]) { c.ellipse(x, top + 11, 3.5, 3.5, P.white[4]); c.rect(x - 1, top + 10, 3, 3, P.ink); c.set(x - 1, top + 10, P.white[4]) }
    c.line(9, top + 6, 16, top + 8, W[0], 2); c.line(31, top + 6, 24, top + 8, W[0], 2)
    const my = 38 - open - 3
    c.ellipse(20, my + open / 2 + 1, 12, open / 2 + 2, P.red[0]); c.ellipse(20, my + open - 0.5, 7, 2.5, P.red[3])
    for (let x = 11; x <= 27; x += 4) c.poly([[x - 1, my], [x + 1, my + 4], [x + 3, my]], P.white[4])
    for (let x = 13; x <= 25; x += 4) c.poly([[x - 1, my + open + 2], [x + 1, my + open - 1], [x + 3, my + open + 2]], P.white[3])
    c.outline()
  }
}
object('isle-snapper', 40, 44, 4, snapper([P.earth[1], P.earth[2], P.red[2], P.red[3]]))
object('isle-snapper-moss', 40, 44, 4, snapper([P.wall[0], P.grass[0], P.grass[1], P.grass[3]]))

/** The campfire burning: the unlit logs with flames over them. */
object('isle-campfire', 60, 56, 4, (c, i) => {
  c.ellipse(30, 34, 28, 17, P.gold[3], 40); c.ellipse(30, 32, 18, 12, P.gold[3], 50)
  logs(c, 2, 18)
  const flame = (x, base, w, h, col, lean) => c.poly([[x - w, base - h * 0.25], [x - w * 0.55, base - h * 0.65], [x + lean, base - h], [x + w * 0.6, base - h * 0.55], [x + w, base - h * 0.2], [x + w * 0.5, base], [x - w * 0.5, base]], col)
  const sway = [-2, 1, 2, -1][i], high = [0, 3, 1, 4][i]
  flame(30, 40, 11, 27 + high, P.red[2], sway)
  flame(29, 40, 8, 21 + (high ^ 2), P.red[4], -sway)
  flame(30, 40, 5.5, 15 + (high % 3), P.gold[3], sway / 2)
  flame(30, 39, 3, 8, P.gold[5], 0)
  for (let k = 0; k < 4; k++) c.rect(22 + Math.floor(hash(k, i, 95) * 17), 3 + Math.floor(hash(k, i + 4, 95) * 14), 1, 2, P.gold[k % 2 ? 3 : 2])
  c.outline('#4a2030', 120)
}, 8)

// ---------------------------------------------------------------- HUD
const icon = (name, w, h, draw) => { const c = new Canvas(w, h); draw(c); icons[name] = c }
const HEART = ['.kkk...kkk.', 'krrrk.krrrk', 'kwwrrkrrrrk', 'kwrrrrrrrrk', 'krrrrrrrrdk', '.krrrrrrdk.', '..krrrrdk..', '...krrdk...', '....kdk....', '.....k.....']
const heart = (name, fill) => icon(name, 11, 10, (c) => HEART.forEach((row, y) => [...row].forEach((ch, x) => {
  if (ch === '.') return
  if (ch === 'k') return c.set(x, y, P.ink)
  if (!fill(x)) return c.set(x, y, P.roof[1])
  c.set(x, y, ch === 'w' ? P.red[4] : ch === 'd' ? P.red[1] : P.red[2])
})))
heart('heart-full', () => true)
heart('heart-half', (x) => x < 6)
heart('heart-empty', () => false)
const panel = (c, x, y, w, h) => { c.rect(x, y, w, h, P.ink); c.rect(x + 1, y + 1, w - 2, h - 2, P.roof[0]); c.rect(x + 1, y + 1, w - 2, 1, P.roof[2]) }
icon('counter-panel', 56, 16, (c) => panel(c, 0, 0, 56, 16))
icon('icon-crew', 20, 14, (c) => {
  for (const x of [5, 10, 15]) { c.ellipse(x, 3, 2, 2, P.white[3]); c.poly([[x - 2, 10], [x - 1, 5], [x + 2, 5], [x + 3, 10]], P.white[2]) }
  c.poly([[0, 9], [20, 9], [17, 13], [3, 13]], P.white[3]); c.outline()
})
icon('icon-cog', 16, 16, (c) => {
  for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; c.line(8, 8, Math.round(8 + Math.cos(a) * 6), Math.round(8 + Math.sin(a) * 6), P.white[3], 2) }
  c.ellipse(8, 8, 5, 5, P.white[3]); c.ellipse(8, 8, 2, 2, P.ink); c.outline()
})
icon('icon-radio', 32, 18, (c) => {
  panel(c, 0, 0, 32, 18); c.rect(2, 2, 28, 14, P.red[1])
  c.line(5, 5, 10, 10, P.gold[3]); c.line(15, 5, 10, 10, P.gold[3]); c.line(10, 5, 10, 14, P.gold[3], 2); c.rect(7, 14, 8, 1, P.gold[2])
  c.rect(19, 3, 8, 12, P.red[2]); for (let y = 5; y < 13; y += 2) c.rect(21, y, 4, 1, P.ink)
})
icon('icon-fuel', 14, 20, (c) => {
  c.rect(4, 1, 6, 3, P.gold[1]); c.rect(2, 4, 10, 15, P.red[3]); c.rect(2, 4, 3, 15, P.red[4]); c.rect(9, 4, 3, 15, P.red[2])
  c.rect(2, 9, 10, 5, P.white[2]); c.rect(5, 10, 4, 3, P.ink); c.outline()
})
icon('icon-plank', 30, 22, (c) => {
  c.poly([[2, 12], [22, 2], [28, 6], [8, 16]], P.warm[4]); c.poly([[2, 12], [8, 16], [8, 20], [2, 16]], P.warm[2]); c.poly([[8, 16], [28, 6], [28, 10], [8, 20]], P.warm[3])
  c.line(7, 12, 22, 5, P.warm[3]); c.line(9, 14, 24, 7, P.warm[5]); c.line(8, 18, 27, 9, P.grass[1]); c.outline()
})
/** Our own mascot for the corner: a lookout with sea-green hair and goggles. */
icon('portrait', 48, 56, (c) => {
  c.poly([[2, 4], [46, 2], [34, 40], [8, 55]], P.blue[1]); c.poly([[5, 7], [42, 5], [32, 38], [11, 50]], P.blue[0])
  const hair = ['#1f4a58', '#2f7a72', '#4fae8c', '#96dcae']
  for (const [x, y] of [[6, 16], [10, 6], [20, 2], [32, 4], [40, 13], [41, 26], [5, 28]]) c.poly([[x - 2, y], [24, 18], [20, 30]], hair[1])
  c.ball(24, 20, 16, 14, hair, { rough: 0.3 })
  c.ball(24, 29, 12, 13, P.skin, { rough: 0.15 })
  c.poly([[10, 22], [22, 14], [19, 22], [31, 14], [28, 21], [38, 18], [37, 26], [11, 27]], hair[2])
  c.rect(10, 24, 28, 3, W[1])
  for (const x of [17, 31]) { c.ellipse(x, 26, 6, 5, P.gold[1]); c.ellipse(x, 26, 4, 3.2, P.blue[3]); c.rect(x - 2, 24, 2, 2, P.white[4]) }
  c.ellipse(24, 36, 6, 3.5, P.red[0]); c.rect(20, 34, 9, 2, P.white[4]); c.rect(23, 31, 3, 2, P.skin[0])
  c.poly([[12, 40], [24, 46], [37, 40], [40, 52], [10, 54]], P.red[2]); c.line(14, 43, 24, 48, P.red[3], 2)
  c.outline()
})
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111']
icon('digits', 80, 12, (c) => DIGITS.forEach((bits, n) => [...bits].forEach((b, k) => b === '1' && c.rect(n * 8 + (k % 3) * 2 + 1, 1 + Math.floor(k / 3) * 2, 2, 2, P.gold[3])))
)
icons.digits.outline()

// ---------------------------------------------------------------- writing
function characterDef(id, s) {
  const name = id.split('/')[1]
  const title = name.replace(/^isle-/, 'Isle ').replace(/(^|[ -])\w/g, (m) => m.toUpperCase()).replaceAll('-', ' ')
  const base = { version: 2, name: title, tags: ['isle'], pivot: { x: 0.5, y: 1 } }
  if (s.walk) {
    const row = (k) => Object.fromEntries(FACINGS.map((f, r) => [f, k.map((i) => r * 4 + i)]))
    return { ...base, facing: 'four', sheets: { walk: { image: `sprites/${id}/walk.png`, frameWidth: s.fw, frameHeight: s.fh, margin: 0, spacing: 0 } },
      clips: {
        idle: { sheet: 'walk', fps: 1, loop: false, directional: true, byFacing: row([0]) },
        walk: { sheet: 'walk', fps: 8, loop: true, directional: true, byFacing: row([0, 1, 2, 3]) },
      }, bindings: {}, still: { sheet: 'walk', frame: 0 } }
  }
  const frames = s.frames.map((_, i) => i)
  return { ...base, profile: 'prop', facing: 'none', sheets: { sheet: { image: `sprites/${id}/sheet.png`, frameWidth: s.fw, frameHeight: s.fh, margin: 0, spacing: 0 } },
    clips: { idle: { sheet: 'sheet', fps: s.fps ?? 2, loop: true, directional: false, frames } }, bindings: {}, still: { sheet: 'sheet', frame: 0 } }
}
export function saveActors() {
  for (const [id, s] of Object.entries(sheets)) {
    s.c.save(guard(path.join(GFX, 'sprites', id, s.walk ? 'walk.png' : 'sheet.png')))
    const def = guard(path.join(DEFS, `${id}.json`))
    fs.writeFileSync(def, JSON.stringify(characterDef(id, s), null, 2) + '\n')
  }
  for (const [name, c] of Object.entries(icons)) c.save(guard(path.join(GFX, 'images/isle/hud', `${name}.png`)))
  console.log(Object.keys(sheets).length, 'sheets,', Object.keys(icons).length, 'icons')
}
if (process.argv[1]?.endsWith('actors.mjs')) saveActors()
