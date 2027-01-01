// The tileset Outside/crossings (Tile Valley's south, scripts/demos/tiles.mjs), drawn here: ways over what is not flat ground
// (docs/tilesets.md "Movement", docs/engine-design.md "Climbable walls" and "Bridges").
//
//   row 0  a rock wall as high as you like (top edge, face, foot: solid), a ladder and vines on it (Movement: Climb), stairs up
//   row 1  handholds to lay over the wall (for a Climbable Wall), ledges (Movement: Ledge)
//   row 2  planks of a bridge that runs left to right (rail on top, plain edge, rail at the bottom), and of one that runs up

import path from 'node:path'
import zlib from 'node:zlib'
import { encodePng } from '../../../shared/pngEncode.ts'
import { cleanTilesetMeta } from '../../../shared/tileset.ts'
import { PROJECT, json } from '../kit.mjs'

export const CROSSINGS = 'crossings.png'
const S = 32
const COLS = 12
const ROWS = 3

const pixels = new Uint8Array(COLS * S * ROWS * S * 4)
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255]
function hash(x, y, salt = 0) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** A pen on the tile (tx, ty): `dot` leaves what is outside the tile out. */
const tileAt = (tx, ty) => {
  const dot = (x, y, c) => {
    if (x >= 0 && y >= 0 && x < S && y < S) pixels.set(rgb(c), ((ty * S + y) * COLS * S + tx * S + x) * 4)
  }
  const box = (x, y, w, h, c) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dot(x + i, y + j, c)
  }
  return { dot, box }
}

// ── the rock wall ───────────────────────────────────────────────────────────────────────────────

const PARTS = ['top', 'face', 'foot']
const LIP = 8
/** Courses of stones, 11 px high, their joints shifted from course to course; it repeats every tile both ways (33 px of courses cut at 32). */
function rock(pen, part) {
  for (let y = part === 'top' ? LIP : 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const course = Math.floor(y / 11)
      const joint = (x + course * 9) % 16
      const stone = Math.floor((x + course * 9) / 16) % 2
      let c = hash(stone, course, 3) < 0.5 ? '#8d765f' : '#97806a'
      if (hash(x, y, 7) < 0.08) c = '#a58f78'
      if (y % 11 === 0) c = '#ab957d'
      if (joint === 0 || y % 11 === 10) c = '#6b5746'
      if (part === 'foot' && y > 27) c = '#4a3a2e'
      pen.dot(x, y, c)
    }
  }
  if (part !== 'top') return
  // the ground hangs over the edge in blades
  for (let x = 0; x < S; x++) {
    const hang = LIP + Math.floor(hash(x >> 1, 0, 11) * 4)
    for (let y = LIP - 2; y < hang; y++) pen.dot(x, y, y === hang - 1 ? '#5f7440' : '#7f9857')
    pen.dot(x, hang, '#5a4838')
  }
}
function ladder(pen, part) {
  const from = part === 'top' ? 2 : 0
  const to = part === 'foot' ? 30 : S
  for (const x of [7, 22]) {
    pen.box(x, from, 3, to - from, '#b98a4e')
    pen.box(x + 2, from, 1, to - from, '#7a5529')
    pen.box(x - 1, from, 1, to - from, '#4b3318')
    pen.box(x + 3, from, 1, to - from, '#4b3318')
  }
  for (let y = 4; y < to - 2; y += 8) {
    if (y < from) continue
    pen.box(10, y, 12, 2, '#d3a767')
    pen.box(10, y + 2, 12, 1, '#6d4a23')
  }
}
function vines(pen, part) {
  for (const [x0, salt] of [[4, 1], [11, 2], [18, 3], [26, 4]]) {
    const to = part === 'foot' ? 22 + Math.floor(hash(x0, 0, salt) * 8) : S
    for (let y = part === 'top' ? 3 : 0; y < to; y++) {
      const x = x0 + Math.round(Math.sin((y * Math.PI) / 16) * 1.5)
      pen.box(x, y, 2, 1, '#3f6b2f')
      if (y % 6 === salt) {
        pen.box(x - 3, y, 3, 2, '#5c9440')
        pen.dot(x - 3, y, '#7db557')
      }
      if (y % 6 === (salt + 3) % 6) {
        pen.box(x + 2, y, 3, 2, '#4f8437')
        pen.dot(x + 3, y, '#7db557')
      }
    }
  }
}
function stairs(pen, part) {
  for (let y = part === 'top' ? 2 : 0; y < (part === 'foot' ? 30 : S); y++) {
    const at = y % 8
    pen.box(0, y, S, 1, at === 0 ? '#d8cbb0' : at < 5 ? '#c2b295' : at === 5 ? '#8f7d63' : '#7a6a54')
  }
}
PARTS.forEach((part, i) => {
  for (const [col, over] of [[0, null], [3, ladder], [6, vines]]) {
    const pen = tileAt(col + i, 0)
    rock(pen, part)
    over?.(pen, part)
  }
  stairs(tileAt(9 + i, 0), part)
})

// ── handholds and ledges ────────────────────────────────────────────────────────────────────────

for (const [col, holds] of [[0, [[6, 13, 0], [20, 18, 1], [9, 26, 2]]], [1, [[21, 3, 2], [7, 10, 1], [19, 19, 0], [8, 27, 2]]]]) {
  const pen = tileAt(col, 1)
  for (const [x, y, kind] of holds) {
    const [light, dark] = [['#f2b84b', '#b3761e'], ['#e4705a', '#9c3a2b'], ['#6fb3e0', '#33709c']][kind]
    pen.box(x, y, 6, 4, dark)
    pen.box(x, y, 6, 2, light)
    pen.box(x + 1, y + 4, 4, 1, '#4a3a2e')
  }
}
/** A low bank seen from the front: grass on top, a strip of earth below. */
function bank(pen, from, to) {
  for (let x = from; x < to; x++) {
    const top = 12 + (hash(x >> 1, 1, 21) < 0.4 ? 1 : 0)
    pen.dot(x, top, '#b7cc85')
    pen.dot(x, top + 1, '#7f9857')
    for (let y = top + 2; y < 24; y++) pen.dot(x, y, hash(x, y, 22) < 0.12 ? '#a5835a' : y < 17 ? '#94724c' : '#7c5d3d')
    pen.dot(x, 24, '#523c27')
    pen.dot(x, 25, '#6f8350')
  }
}
bank(tileAt(3, 1), 6, S)
bank(tileAt(4, 1), 0, S)
bank(tileAt(5, 1), 0, 26)
// one hopped to the right (its flipped copy: to the left)
for (let y = 0; y < S; y++) {
  const pen = tileAt(6, 1)
  const edge = 12 + (hash(1, y >> 1, 23) < 0.4 ? 1 : 0)
  pen.dot(edge, y, '#b7cc85')
  pen.dot(edge + 1, y, '#7f9857')
  for (let x = edge + 2; x < 19; x++) pen.dot(x, y, hash(x, y, 24) < 0.12 ? '#a5835a' : '#86663f')
  pen.dot(19, y, '#523c27')
  pen.dot(20, y, '#6f8350')
}

// ── planks ──────────────────────────────────────────────────────────────────────────────────────

const WOOD = ['#b07a45', '#a9733f', '#b8834d']
/** `along`: the bridge runs left to right, so its planks lie across it (up and down). */
function planks(pen, along) {
  for (let a = 0; a < S; a++) {
    for (let b = 0; b < S; b++) {
      const at = a % 8
      const c = at === 7 ? '#6d4522' : at === 0 ? '#c79459' : hash(a, b >> 2, 31) < 0.08 ? '#94632f' : WOOD[(a >> 3) % 3]
      if (along) pen.dot(a, b, c)
      else pen.dot(b, a, c)
    }
  }
}
const deck = (col, along, draw) => {
  const pen = tileAt(col, 2)
  planks(pen, along)
  draw?.(pen)
}
const beam = (pen, x, y, w, h) => {
  pen.box(x, y, w, h, '#5a3819')
  if (w > h) pen.box(x, y, w, 2, '#d1a165')
  else pen.box(x, y, 2, h, '#d1a165')
}
deck(0, true, (pen) => {
  beam(pen, 0, 0, S, 5)
  pen.box(0, 5, S, 1, '#7d5228')
})
deck(1, true)
/** The side of the deck under its lower edge. */
const side = (pen) => {
  pen.box(0, 26, S, 1, '#d1a165')
  pen.box(0, 27, S, 4, '#5a3819')
  pen.box(0, 31, S, 1, '#38220e')
}
deck(2, true, side)
deck(3, true, (pen) => {
  side(pen)
  beam(pen, 0, 22, S, 5)
})
deck(4, false, (pen) => beam(pen, 0, 0, 5, S))
deck(5, false, (pen) => beam(pen, 27, 0, 5, S))

const png = Buffer.from(encodePng(COLS * S, ROWS * S, pixels, (d) => zlib.deflateSync(d, { level: 9 })))

// ── the tiles' data ─────────────────────────────────────────────────────────────────────────────

const tiles = {}
PARTS.forEach((_, i) => {
  tiles[`${i},0`] = { collision: 'full' }
  tiles[`${3 + i},0`] = { movement: { kind: 'climb' } }
  tiles[`${6 + i},0`] = { movement: { kind: 'climb', speed: 0.6 } }
})
for (const x of [3, 4, 5]) tiles[`${x},1`] = { movement: { kind: 'ledge', hop: 'down' } }
tiles['6,1'] = { movement: { kind: 'ledge', hop: 'right' }, alternatives: [{ id: 1, flipH: true }] }

/** The picture and its metadata, written only when missing. */
export const crossingsFiles = [
  [path.join(PROJECT, 'tilesets', 'Outside', CROSSINGS), png, { once: true }],
  [path.join(PROJECT, 'tilesets', 'Outside', 'crossings.json'), json({ name: 'crossings', ...cleanTilesetMeta({ tiles }) }), { once: true }],
]
