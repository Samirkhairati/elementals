// Concrete walls with post caps, short (face 1 cell) and tall (face 4 cells), and their side stairs.
// The painted cells are the raised floor; the face hangs below its south edges.   node <this file> [--force]
import fs from 'node:fs'
import path from 'node:path'
import { cleanTilesetMeta } from '../../../../shared/tileset.ts'
import { REPO, S, TEMPLATE, hash, hex, newImage, noise, writePng, writeTileset } from '../lib.mjs'

const C = {
  floor: '#989d6f', floorDk: '#949a6b', floorLt: '#9da273', seam: '#7d7d5f',
  lipHi: '#e3e8a4', lip: '#d2d88d', lipDk: '#b3b87b', brown: '#5c513f', brownDk: '#484039', ink: '#38323c', rim: '#a9ae8c', rimDk: '#535a5d',
  face: '#404a46', faceDk: '#3b433f', faceLt: '#475149', brick: '#465048', mortar: '#37343c', base: '#35363d', stain: '#5d6147',
  tread: '#abb07d', treadLt: '#bfc48b', treadDk: '#8f9469', treadTop: '#4c5752', under: '#3b3d42', blue: '#71888d', rust: '#8c6251',
}

const put = (img, x, y, c, a = 255) => { if (y >= 0 && y < img.length && x >= 0 && x < img[0].length) img[y][x] = hex(c, a) }
const rect = (img, x0, y0, x1, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) put(img, x, y, c) }

function floorAt(x, y) {
  const f = noise(x, y, 8, 51) * 0.4 + noise(x, y, 16, 52) * 0.6, h = hash(x, y, 53)
  if (h < 0.015) return C.floorDk
  return f > 0.7 ? C.floorLt : f < 0.28 ? C.floorDk : C.floor
}

/** How strongly the brickwork shows at depth v of a face fh tall: clear under the coping and at the foot, plaster between. */
function courses(v, fh) {
  if (fh <= S) return v < 11 ? 0.95 : v > 17 ? 0.85 : 0.2
  if (v < 13 || v > fh - 26) return 0.95
  return v < 24 || v > fh - 42 ? 0.45 : 0
}
/** One pixel of brickwork: courses of 4 px, a joint every 8 to 14 px, repeating every 32 px across. */
function brick(x, v, fh, salt) {
  const course = v >> 2, row = v & 3
  const first = Math.floor(hash(course, 1, 7) * 14), second = first + 12 + Math.floor(hash(course, 2, 7) * 6)
  const inner = x > 3 && x < 28 // the edges are the same in every variant, so neighbours meet
  const seed = inner ? salt : 0
  const shown = hash(x >> 3, course, 61 + seed) < courses(v, fh)
  if (shown && (row === 3 || (row < 3 && (x === first || x === second % 32)))) return C.mortar
  if (shown && hash(x >> 3, course, 67 + seed) < 0.28) return row === 0 ? C.faceLt : C.brick
  const h = hash(x, v, 63)
  return h < 0.02 ? C.faceDk : h > 0.985 ? C.faceLt : C.face
}

/** The face below the coping, image rows `S` to the bottom. */
function drawFace(img, x0, x1, fh, salt) {
  for (let v = 0; v < fh; v++) for (let x = x0; x < x1; x++) {
    let c = brick(x, v, fh, salt)
    if (v < 2) c = C.ink
    else if (v < 4) c = C.mortar
    else if (v >= fh - 3) c = C.ink
    else if (v >= fh - 8) c = hash(x >> 2, v >> 2, 71) < 0.3 ? C.mortar : C.base
    put(img, x, S + v, c, v === fh - 1 ? 150 : 255)
  }
}

/** The pillar under a post cap, `x0` to `x1` across. */
function pilaster(img, x0, x1, fh) {
  for (let v = 0; v < fh; v++) for (let x = x0; x < x1; x++) {
    const course = v >> 2, shown = courses(v, fh) > 0.3
    let c = x === x0 + 1 ? C.faceLt : C.face
    if (shown && ((v & 3) === 3 || ((v & 3) < 3 && x === x0 + 4 + ((course & 1) * 8)))) c = C.mortar
    if (v < 4) c = x < x0 + 2 || x >= x1 - 2 ? C.brownDk : C.brown
    else if (v < 6) c = C.ink
    else if (v >= fh - 8) c = C.base
    if (x === x0 || x === x1 - 1 || v >= fh - 2) c = C.ink
    put(img, x, S + v, c, v === fh - 1 ? 150 : 255)
  }
}

/** A square post cap with its top at (x, y). */
function cap(img, x, y, w, h) {
  rect(img, x, y, x + w, y + h, C.rim)
  rect(img, x + 1, y + 1, x + w - 1, y + h - 1, C.ink)
  rect(img, x + 3, y + 3, x + w - 3, y + h - 3, C.lip)
  rect(img, x + 3, y + 3, x + w - 3, y + 4, C.lipHi)
  if (h > 10) rect(img, x + 3, y + h - 5, x + w - 3, y + h - 3, C.rimDk)
}

function draw(bits, fh, { seam = false, post = false, salt = 0, stain = false } = {}) {
  const has = (b) => bits.includes(b)
  const img = newImage(has('s') ? S : S + fh)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) put(img, x, y, floorAt(x, y))
  if (seam) {
    rect(img, 0, 0, 1, S, C.seam); rect(img, 1, 0, 2, S, C.floorLt)
    for (const y of [3, 27]) { rect(img, 3, y, 7, y + 1, C.seam); rect(img, 3, y === 3 ? 3 : 24, 4, y === 3 ? 7 : 28, C.seam) }
  }

  // side and north coping
  if (!has('n')) {
    rect(img, 0, 0, S, 1, C.ink); rect(img, 0, 1, S, 2, C.lipHi); rect(img, 0, 2, S, 5, C.lip)
    rect(img, 0, 5, S, 6, C.lipDk); rect(img, 0, 6, S, 7, C.seam)
  }
  for (const [open, at] of [[!has('w'), (i) => i], [!has('e'), (i) => S - 1 - i]]) {
    if (!open) continue
    ;[C.ink, C.lip, C.lipHi, C.lip, C.lip, C.lip, C.lipDk, C.seam].forEach((c, i) => { for (let y = 0; y < S; y++) put(img, at(i), y, c) })
  }

  // the south coping and the face under it
  if (!has('s')) {
    rect(img, 0, 15, S, 16, C.seam); rect(img, 0, 16, S, 17, C.lipHi); rect(img, 0, 17, S, 25, C.lip); rect(img, 0, 25, S, 26, C.lipDk)
    rect(img, 0, 26, S, 30, C.brown); rect(img, 0, 30, S, 32, C.brownDk)
    for (let x = 0; x < S; x++) for (let y = 17; y < 25; y++) if (hash(x, y, 81) < 0.05) put(img, x, y, C.lipDk)
    drawFace(img, 0, S, fh, salt)
    if (stain) for (const [cx, cy, r] of [[11, 0.38, 5], [17, 0.46, 3], [22, 0.6, 2]]) {
      const mid = S + Math.round(fh * cy)
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y * 2 <= r * r && hash(cx + x, y, 91) < 0.6) put(img, cx + x, mid + y, C.stain)
    }
    const ends = []
    if (!has('w')) ends.push([0, has('e') ? 18 : 13])
    if (!has('e')) ends.push([has('w') ? 14 : 19, S])
    if (post && has('w') && has('e')) ends.push([7, 25])
    for (const [x0, x1] of ends) {
      pilaster(img, x0, x1, fh)
      cap(img, x0, 13, x1 - x0, 18)
      rect(img, x0, 31, x1, 32, C.brownDk)
    }
  }

  // small caps at the outer north corners and where the coping turns inwards
  if (!has('n') && !has('w')) cap(img, 0, 0, 12, 11)
  if (!has('n') && !has('e')) cap(img, 20, 0, 12, 11)
  if (has('n') && has('w') && !has('nw')) cap(img, 0, 0, 10, 9)
  if (has('n') && has('e') && !has('ne')) cap(img, 22, 0, 10, 9)
  if (has('s') && has('w') && !has('sw')) cap(img, 0, 14, 14, 18)
  if (has('s') && has('e') && !has('se')) cap(img, 18, 14, 14, 18)
  return img
}

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]

/** The coping and the face block; the floor is walkable. */
function collision(bits, fh) {
  const has = (b) => bits.includes(b)
  const out = []
  if (!has('n')) out.push(box(0, 0, 32, 7))
  if (!has('w')) out.push(box(0, 0, 8, 32))
  if (!has('e')) out.push(box(24, 0, 32, 32))
  if (!has('s')) out.push(box(0, 24, 32, 32 + fh))
  if (has('n') && has('w') && !has('nw')) out.push(box(0, 0, 8, 7))
  if (has('n') && has('e') && !has('ne')) out.push(box(24, 0, 32, 7))
  if (has('s') && has('w') && !has('sw')) out.push(box(0, 24, 8, 32))
  if (has('s') && has('e') && !has('se')) out.push(box(24, 24, 32, 32))
  return out
}

const same = (a, b) => a.length === b.length && a.every((bit) => b.includes(bit))
const STRAIGHT = ['n', 'e', 'w', 'nw', 'ne']
const FULL = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']

function writeWall({ name, set, terrain, cells }) {
  const fh = cells * S, slot = 1 + cells
  const tile = (col, row, bits, options, weight) => {
    const img = draw(bits, fh, options)
    const polygons = collision(bits, fh)
    const data = {}
    if (img.length > S) Object.assign(data, { size: { w: 1, h: slot }, origin: { x: 0, y: fh }, z: 1 })
    if (polygons.length) data.collision = { polygons }
    return { col, row, img, bits, data, weight }
  }
  const straight = TEMPLATE.find((t) => same(t.bits, STRAIGHT)), full = TEMPLATE.find((t) => same(t.bits, FULL))
  const tiles = TEMPLATE.map((t) => tile(t.x, t.y * slot, t.bits, {}, t === full ? 6 : t === straight ? 4 : undefined))
  // variants in the row below the template
  const row = 4 * slot
  tiles.push(
    tile(0, row, STRAIGHT, { post: true }, 1.5),
    tile(1, row, STRAIGHT, { salt: 3 }, 2),
    tile(2, row, STRAIGHT, { salt: 5, stain: true }, 0.6),
    tile(3, row, STRAIGHT, { seam: true, salt: 9 }, 1),
    tile(4, row, FULL, { seam: true }, 0.8),
  )
  writeTileset({ name, terrain: { set, id: 'floor', name: terrain, color: '#989d6f' }, tiles })
}

// ---- stairs ----------------------------------------------------------------------------------------------------------
// A flight `cells` columns wide drops `cells` rows: two 16 px steps a column, a floor two cells deep, a face under it.
const DEPTH = 52, FRONT = 6

function flight(cells) {
  const width = cells * S, height = (cells + 2) * S, base = height
  const img = newImage(height, width)
  for (let i = 0; i < cells * 2; i++) {
    const x0 = i * 16, top = 8 + 16 * i, foot = top + DEPTH + FRONT
    for (let x = x0; x < x0 + 16; x++) {
      for (let y = top; y < top + DEPTH; y++) {
        const t = y - top
        let c = t < 1 ? C.ink : t < 7 ? C.treadTop : t < 9 ? C.treadDk : C.tread
        if (t === 28) c = C.treadDk
        else if (t === 9 || t === 29) c = C.treadLt
        else if (t > 9 && hash(x, y, 93) < 0.04) c = C.treadDk
        if (x === x0 + 2 && t >= 9 && t !== 28) c = C.treadLt
        if (x === x0) c = C.ink
        if (x === x0 + 15 && t >= 7) c = C.treadDk
        put(img, x, y, c)
      }
      for (let y = top + DEPTH; y < foot; y++) put(img, x, y, x === x0 ? C.ink : y < top + DEPTH + 4 ? C.brown : C.brownDk)
      // the side of the flight, down to the ground
      for (let y = foot; y < base; y++) {
        // the brick rows carry on from the wall beside it
        const v = y - foot, left = base - y
        let c = brick(x & 31, y - 2 * S, cells * S, 0)
        if (v < 2 || left <= 3) c = C.ink
        else if (v < 14) c = C.under
        else if (left <= 8) c = C.base
        if (x === x0) c = C.ink
        put(img, x, y, c, left === 1 ? 150 : 255)
      }
    }
    // the stacked ends under each step
    ;[[C.blue, 3], [C.rust, 6]].forEach(([c, v]) => {
      if (foot + v + 3 < base - 3) rect(img, x0 + 3, foot + v, x0 + 13, foot + v + 2, hash(i, v, 95) < 0.8 ? c : C.stain)
    })
    for (let y = top; y < base - 1; y++) put(img, x0 + 15, y, y < foot ? (y < top + DEPTH ? C.ink : C.brownDk) : C.ink)
  }
  return img
}
const mirror = (img) => img.map((line) => [...line].reverse())

function writeStairs() {
  const name = 'ledgestairs'
  const dir = path.join(REPO, 'project/tilesets/Outside')
  if (fs.existsSync(path.join(dir, `${name}.png`)) && !process.argv.includes('--force')) throw new Error(`${name} exists: pass --force`)
  // tall flights at columns 0 and 5, short ones at columns 10 and 11; each block is stamped whole
  const blocks = [
    { col: 0, img: flight(4), left: false }, { col: 5, img: mirror(flight(4)), left: true },
    { col: 10, img: flight(1), left: false }, { col: 11, img: mirror(flight(1)), left: true },
  ]
  const width = 12 * S, height = 6 * S
  const rgba = new Uint8Array(width * height * 4)
  const tiles = {}
  for (const { col, img, left } of blocks) {
    const cells = img[0].length / S
    img.forEach((line, y) => line.forEach((p, x) => p && rgba.set(p, (y * width + col * S + x) * 4)))
    for (let ty = 0; ty < img.length / S; ty++) for (let tx = 0; tx < cells; tx++) {
      // below the treads is solid
      const column = left ? cells - 1 - tx : tx
      const polygons = []
      for (const half of [0, 1]) {
        const i = column * 2 + (left ? 1 - half : half)
        const from = Math.max(0, 8 + 16 * i + DEPTH - ty * S)
        if (from < S) polygons.push(box(half * 16, from, half * 16 + 16, S))
      }
      if (polygons.length) tiles[`${col + tx},${ty}`] = { collision: { polygons } }
    }
  }
  writePng(path.join(dir, `${name}.png`), width, height, rgba)
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ name, ...cleanTilesetMeta({ tiles }) }, null, 2) + '\n')
  console.log(`${name}: ${width} x ${height}`)
}

writeWall({ name: 'ledgewall-short', set: 'Ledge Walls (short)', terrain: 'Short Wall', cells: 1 })
writeWall({ name: 'ledgewall-tall', set: 'Ledge Walls (tall)', terrain: 'Tall Wall', cells: 4 })
writeStairs()
