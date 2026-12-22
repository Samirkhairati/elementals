// Plain rock cliffs (no vegetation): tall tiles whose face hangs into the cell below. node <this file> [--force]
import { CLIFF_MARGINS, S, TEMPLATE, hash, hex, mod, newImage, noise, shapeMask, writeTileset } from '../lib.mjs'

const TH = 2 * S
const { side: SIDE, north: NORTH, south: SOUTH } = CLIFF_MARGINS
const WOB_H = [0,0,1,2,2,1,0,-1,-1,0,1,1,0,0,1,2,1,0,-1,0,1,1,0,-1,-1,0,1,2,2,1,0,0]
const WOB_V = [0,1,1,0,-1,-1,0,1,2,2,1,0,0,-1,0,1,1,0,-1,0,1,2,1,0,-1,-1,0,1,1,0,0,0]
const C = {
  earth: '#b9987c', earthDk: '#ab896f', earthLt: '#c5a688', stone: '#d6bb9b', stoneDk: '#94735d', lip: '#d2a67c', ink: '#2e1b2a',
  rock: ['#3c2434', '#512f3b', '#693c40', '#834d45', '#9d644c', '#bb8560'],
}

const PEBBLES = [[7, 9], [23, 4], [18, 22], [28, 27]]
function ground(x, y) {
  for (const [px, py] of PEBBLES) {
    if (y === py && (x === px || x === px + 1)) return C.stone
    if (y === py + 1 && (x === px || x === px + 1)) return C.stoneDk
  }
  const f = noise(x, y, 4, 31) * 0.6 + noise(x, y, 8, 32) * 0.4, h = hash(x, y, 1)
  if (f > 0.64) return C.earthLt
  if (f < 0.34) return C.earthDk
  return h < 0.04 ? C.earthDk : h > 0.96 ? C.earthLt : C.earth
}

const STONES = [[6, 7, 9, 10], [22, 5, 7, 7.5], [20, 18, 10.5, 10], [2, 21, 7.5, 10], [31, 14, 6, 6.5], [11, 29, 9, 8], [27, 30, 7, 7], [13, 17, 4, 4.5]]
/** Shade 0-5 of the rock face at (x, depth below the lip); repeats every 32 px across. */
function rock(x, v) {
  let best = 9, second = 9, bx = 0, by = 0
  for (const [cx, cy, rx, ry] of STONES) {
    const dx = (mod(x - cx + 16, 32) - 16) / rx, dy = (v - cy) / ry
    const q = Math.hypot(dx, dy) + (hash(mod(x, 32) >> 2, v >> 2, 11) - 0.5) * 0.28
    if (q < best) { second = best; best = q; bx = dx; by = dy } else if (q < second) second = q
  }
  if (best > 1.08 || second - best < 0.11) return best > 1.2 ? 0 : 1
  const light = 2.7 - by * 2.1 - bx - Math.max(0, best - 0.65) * 1.6 + (hash(mod(x, 32) >> 1, v >> 1, 3) - 0.5) * 0.7
  return Math.max(1, Math.min(5, Math.round(light)))
}

const WALL = 30
const BUMP = [0,2,3,3,4,3,2,0,-1,1,2,3,3,2,1,-1,0,2,4,4,4,3,1,0,-1,1,2,2,3,2,1,0]
const DOMES = [[3, 5, 5], [11, 4, 3], [19, 6, 6], [28, 4, 4]] // rocks of the north rim: centre, half width, height

function draw(bits) {
  const top = shapeMask(bits, { ...CLIFF_MARGINS, wobH: WOB_H, wobV: WOB_V })
  const has = (b) => bits.includes(b)
  const img = newImage(TH)
  const kind = Array.from({ length: TH }, () => Array(S).fill(''))
  const set = (x, y, c, k, a = 255) => { img[y][x] = hex(c, a); kind[y][x] = k }
  const isTop = (x, y) => y >= 0 && y < S && top(x, y)

  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (top(x, y)) set(x, y, ground(x, y), 'top')

  // the face below every southern edge
  for (let y = 0; y < TH; y++) for (let x = 0; x < S; x++) {
    if (isTop(x, y)) continue
    let d = 0
    for (let k = 1; k <= WALL + 4; k++) if (isTop(x, y - k)) { d = k; break }
    if (!d) continue
    // where the ground goes on below, only an inner corner has a face
    if (has('s')) {
      const notch = (has('w') && !has('sw') && x < SIDE + 1) || (has('e') && !has('se') && x > 30 - SIDE)
      if (!notch || y - d === S - 1) continue
    }
    let end = 0
    if (!has('w') && x < SIDE + 5) end = Math.max(end, SIDE + 5 - x)
    if (!has('e') && x > 31 - SIDE - 5) end = Math.max(end, x - (31 - SIDE - 5))
    const len = WALL + BUMP[x] - Math.round(end * 0.7)
    if (d > len) continue
    let level = rock(x, d - 1)
    if (d <= 3) level = Math.min(level, d)
    if (d > len - 5) level = Math.max(0, level - 1)
    set(x, y, d === len ? C.ink : C.rock[level], 'wall')
  }

  // rocky banks beside the west / east edges
  for (let y = 0; y < TH; y++) for (let x = 0; x < S; x++) {
    if (kind[y][x] || (y >= S && has('s'))) continue
    for (const dir of [1, -1]) {
      let d = 0
      for (let k = 1; k <= 5; k++) { const nx = x + dir * k; if (nx >= 0 && nx < S && (kind[y][nx] === 'top' || kind[y][nx] === 'wall')) { d = k; break } }
      if (!d) continue
      const reach = 4 + Math.sign(WOB_V[mod(y + 5, 32)])
      if (d > reach) break
      set(x, y, d === reach ? C.ink : C.rock[Math.max(1, rock(x + (dir > 0 ? 3 : 19), mod(y, 32)) - (dir > 0 ? 0 : 1))], 'bank')
      break
    }
  }

  // the lit edge of the plateau
  const out = (x, y) => x >= 0 && x < S && y >= 0 && y < S && !top(x, y)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (!top(x, y)) continue
    if (out(x, y + 1) || out(x, y + 2)) set(x, y, hash(x, y, 5) < 0.7 ? C.lip : C.stone, 'top')
    else if (out(x, y - 1) || out(x - 1, y) || out(x + 1, y)) set(x, y, C.rock[3], 'top')
    else if (out(x, y - 2) || out(x - 2, y) || out(x + 2, y)) set(x, y, C.stoneDk, 'top')
  }

  // rocks along the north edge
  const dome = (x) => {
    let h = 2, c = 0, w = 4
    for (const [cx, hw, ht] of DOMES) {
      const dx = mod(x - cx + 16, 32) - 16
      if (Math.abs(dx) > hw) continue
      const v = Math.round(ht * Math.sqrt(1 - (dx / (hw + 0.6)) ** 2))
      if (v > h) { h = v; c = dx; w = hw }
    }
    return { h, lean: c / w }
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (kind[y][x]) continue
    let d = 0
    for (let k = 1; k <= 6; k++) if (y + k < S && kind[y + k][x] === 'top') { d = k; break }
    const { h, lean } = dome(x)
    if (!d || d > h) continue
    set(x, y, d === h ? C.ink : C.rock[d >= h - 1 ? (lean < 0.2 ? 5 : 3) : lean > 0.55 ? 1 : lean < -0.3 ? 4 : 2], 'bank')
  }

  // shadow on the ground under the face
  for (let y = 1; y < TH; y++) for (let x = 0; x < S; x++) {
    if (kind[y][x] || (y >= S && has('s'))) continue
    for (let k = 1; k <= 3; k++) if (y - k >= 0 && kind[y - k][x] === 'wall') { set(x, y, '#140c14', 'shadow', [0, 95, 60, 30][k]); break }
  }

  // loose rocks at the foot
  if (!has('s')) {
    for (const [cx, w, h] of [[10, 4, 3], [24, 3, 2]]) {
      let by = 0
      for (let y = TH - 1; y > 0 && !by; y--) if (kind[y][cx] === 'wall') by = y + 1
      if (!by) continue
      for (let dy = -h; dy <= 1; dy++) for (let dx = -w; dx <= w; dx++) {
        const x = cx + dx, y = by + dy, q = (dx / w) ** 2 + (dy / (dy < 0 ? h : 1.5)) ** 2
        if (q > 1.1 || y >= TH) continue
        set(x, y, q > 0.65 ? C.ink : C.rock[dy < -1 ? (dx < 0 ? 5 : 4) : 2], 'rubble')
      }
    }
  }
  const tall = kind.slice(S).some((r) => r.some(Boolean))
  return { img: tall ? img : img.slice(0, S), tall }
}

/** The rim and the face block; the plateau is walkable. */
function collision(bits, tall) {
  const has = (b) => bits.includes(b)
  const polygons = []
  const rect = (x0, y0, x1, y1) => polygons.push([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }])
  const foot = tall ? S - SOUTH + WALL : S
  if (!has('n')) rect(0, 0, 32, NORTH + 3)
  if (!has('w')) rect(0, 0, SIDE + 2, 32)
  if (!has('e')) rect(32 - SIDE - 2, 0, 32, 32)
  if (!has('s')) rect(0, 32 - SOUTH, 32, foot)
  if (has('n') && has('w') && !has('nw')) rect(0, 0, SIDE + 2, NORTH + 3)
  if (has('n') && has('e') && !has('ne')) rect(32 - SIDE - 2, 0, 32, NORTH + 3)
  if (has('s') && has('w') && !has('sw')) rect(0, 32 - SOUTH, SIDE + 2, foot)
  if (has('s') && has('e') && !has('se')) rect(32 - SIDE - 2, 32 - SOUTH, 32, foot)
  return polygons
}

writeTileset({
  name: 'rockcliff',
  terrain: { set: 'Rock Cliffs', id: 'rock', name: 'Rock Cliff', color: '#9d644c' },
  // slots are two cells tall, so a face has room under its tile
  tiles: TEMPLATE.map(({ x, y, bits }) => {
    const { img, tall } = draw(bits)
    const polygons = collision(bits, tall)
    const data = {}
    if (tall) Object.assign(data, { size: { w: 1, h: 2 }, origin: { x: 0, y: S }, z: 1 })
    if (polygons.length) data.collision = { polygons }
    return { col: x, row: y * 2, img, bits, data }
  }),
})
