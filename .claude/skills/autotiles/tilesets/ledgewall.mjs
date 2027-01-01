// Concrete walls with post caps, short (face 2 cells) and tall (face 4 cells), and their side stairs.
// The painted cells are the raised floor; the face hangs below its south edges.   node <this file> [--force]
import fs from 'node:fs'
import path from 'node:path'
import { cleanTilesetMeta } from '../../../../shared/tileset.ts'
import { REPO, S, TEMPLATE, hash, hex, newImage, noise, writePng, writeTileset } from '../lib.mjs'

const C = {
  floor: '#989d6f', floorDk: '#949a6b', floorLt: '#9da273', seam: '#7d7d5f',
  lipHi: '#e3e8a4', lip: '#d2d88d', lipDk: '#b3b87b', collar: '#b4b598', collarLt: '#c9caac', collarDk: '#92957c', floorSh: '#8c9167', post: '#454650', brown: '#5c513f', brownDk: '#484039', ink: '#38323c', rim: '#a9ae8c', rimDk: '#6c7a6c',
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
  if (fh <= 2 * S) return v < 14 || v > fh - 22 ? 0.95 : v < 22 || v > fh - 30 ? 0.45 : 0.08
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

/** The face below the coping, image rows `S` to the bottom. It stops 4 px short, where its shadow lies on the ground. */
function drawFace(img, x0, x1, fh, salt) {
  for (let v = 0; v < fh; v++) for (let x = x0; x < x1; x++) {
    if (v >= fh - 4) { put(img, x, S + v, C.ink, v < fh - 2 ? 110 : 45); continue }
    let c = brick(x, v, fh, salt)
    if (v < 2) c = C.ink
    else if (v < 4) c = C.mortar
    else if (v >= fh - 6) c = C.ink
    else if (v >= fh - 11) c = hash(x >> 2, v >> 2, 71) < 0.3 ? C.mortar : C.base
    put(img, x, S + v, c)
  }
}

/** Darkens a pixel of the wall beside a pillar. */
function darken(img, x, y, k) {
  const p = img[y]?.[x]
  if (!p) return
  const to = hex('#1d1a22')
  img[y][x] = p[3] < 255 ? [to[0], to[1], to[2], 130] : [0, 1, 2].map((i) => Math.round(p[i] + (to[i] - p[i]) * k)).concat(255)
}
/** The shadow a pillar (`x0` to `x1`) drops on the wall at each side of it: two hard steps. */
function dropShadow(img, x0, x1, fh) {
  for (let v = 6; v < fh; v++) [0.5, 0.5, 0.26, 0.26].forEach((k, i) => {
    if (x0 - 1 - i >= 0) darken(img, x0 - 1 - i, S + v, k)
    if (x1 + i < S) darken(img, x1 + i, S + v, k)
  })
}

/** The pillar under a newel, `x0` to `x1` across. It stands forward: its bricks sit 3 px lower and its foot 4 px further down. */
function pilaster(img, x0, x1, fh) {
  for (let v = 0; v < fh; v++) for (let x = x0; x < x1; x++) {
    const p = v - 3, course = p >> 2, shown = courses(Math.max(p, 0), fh) > 0.3
    let c = x < x0 + 3 ? C.faceLt : C.face
    if (shown && ((p & 3) === 3 || x === x0 + 5 + (course & 1) * 8)) c = C.mortar
    if (v < 5) c = x < x0 + 2 || x >= x1 - 2 ? C.brownDk : C.brown
    else if (v < 7) c = C.ink
    else if (v >= fh - 7) c = C.base
    if (x === x0 || x === x1 - 1 || v >= fh - 2) c = C.ink
    put(img, x, S + v, c)
  }
}

/**
 * A newel, 20 px tall from (x, y): a raised box (light top, dark front) that stands up out of a pale collar. The collar's dark
 * outer line runs on into the edges of the pillar below, so the post sits on the wall.
 */
const NEWEL = 22
function newel(img, x, y, w) {
  rect(img, x, y + 3, x + w, y + 20, C.ink)
  rect(img, x + 1, y + 4, x + w - 1, y + 19, C.collar)
  rect(img, x + 1, y + 4, x + 2, y + 19, C.collarLt)
  rect(img, x + 2, y + 18, x + w - 2, y + 19, C.collarDk)
  // the box: its top corners cut
  for (let j = 0; j < 17; j++) for (let i = 3; i < w - 3; i++) {
    if (j === 0 && (i === 3 || i === w - 4)) continue
    put(img, x + i, y + j, C.ink)
  }
  const l = x + 5, r = x + w - 5
  rect(img, l, y + 2, r, y + 10, C.lip)
  rect(img, l, y + 2, r, y + 3, C.lipHi); rect(img, l, y + 2, l + 1, y + 9, C.lipHi)
  put(img, l, y + 2, C.lipDk); put(img, r - 1, y + 2, C.lipDk)
  rect(img, r - 1, y + 3, r, y + 10, C.lipDk)
  rect(img, l, y + 10, r, y + 11, C.lipDk)
  // the front of the box, in shade
  rect(img, l, y + 11, r, y + 13, C.rimDk)
  rect(img, l, y + 13, r, y + 15, C.post)
}
/** The shade a newel drops on the rail to its right. */
function railShade(img, x, y0, y1) {
  for (let y = y0; y < y1; y++) for (let i = 0; i < 2; i++) {
    const p = img[y]?.[x + i]
    if (p) img[y][x + i] = p.map((c, k) => (k < 3 ? Math.round(c * (i ? 0.86 : 0.72)) : c))
  }
}

/** The rail along an edge, across from the outside: ink, the light band, its shaded edge, the shadow on the floor. */
const RAIL = (width) => [C.ink, C.lipHi, ...Array(width - 5).fill(C.lip), C.lipDk, C.seam, C.floorSh]
const BACK = 10, SIDE = 15

function draw(bits, fh, { post = false, salt = 0, stain = false, end = '' } = {}) {
  const has = (b) => bits.includes(b)
  const img = newImage(has('s') ? S : S + fh)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) put(img, x, y, floorAt(x, y))

  // side and north rails
  const rail = (x, y, c, a, b) => put(img, x, y, c === C.lip && hash(a, b, 81) < 0.05 ? C.lipDk : c)
  const solo = !has('w') && !has('e')
  const w = solo ? 16 : NEWEL
  if (!has('n')) RAIL(BACK).forEach((c, i) => { for (let x = 0; x < S; x++) rail(x, i, c, x, i) })
  for (const [open, at] of [[!has('w'), (i) => i], [!has('e'), (i) => S - 1 - i]]) {
    if (open) RAIL(solo ? 12 : SIDE).forEach((c, i) => { for (let y = 0; y < S; y++) rail(at(i), y, c, i, y) })
  }

  // newels at the outer north corners and where the rails turn inwards at the top
  if (!has('n') && !has('w')) newel(img, 0, 0, w)
  if (!has('n') && !has('e')) newel(img, S - w, 0, w)
  if (has('n') && has('w') && !has('nw')) newel(img, 0, 0, w)
  if (has('n') && has('e') && !has('ne')) newel(img, S - w, 0, w)

  // the front rail and the face under it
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
    if (!has('w') || end === 'w') ends.push([0, w])
    if (!has('e') || end === 'e') ends.push([S - w, S])
    if (post && has('w') && has('e')) ends.push([5, 27])
    for (const [x0, x1] of ends) dropShadow(img, x0, x1, fh)
    for (const [x0, x1] of ends) {
      pilaster(img, x0, x1, fh)
      newel(img, x0, 12, x1 - x0)
      railShade(img, x1, 16, 26)
    }
  }
  if (has('s') && has('w') && !has('sw')) newel(img, 0, 12, w)
  if (has('s') && has('e') && !has('se')) newel(img, S - w, 12, w)
  return img
}

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]

/** The rails and the face block; the floor is walkable. */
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
    tile(3, row, STRAIGHT, { salt: 9 }, 1),
    tile(4, row, FULL, {}, 0.8),
  )
  writeTileset({ name, terrain: { set, id: 'floor', name: terrain, color: '#989d6f' }, tiles })
}

// ---- stairs ----------------------------------------------------------------------------------------------------------
// A flight `cells` columns wide drops `cells` rows: two 16 px steps a column, as thick as a floor two cells deep, with a
// face under it. The steps have upright borders, the wall under them has none. A landing column (the floor's last one, with its pillar) goes beside it.
const TOP = 10, DEPTH = 48, FRONT = 6

function flight(cells) {
  const width = cells * S, height = (cells + 2) * S, base = height
  const img = newImage(height, width)
  for (let i = 0; i < cells * 2; i++) {
    const x0 = i * 16, top = TOP + 16 * i, foot = top + DEPTH + FRONT
    for (let x = x0; x < x0 + 16; x++) {
      for (let y = top; y < top + DEPTH; y++) {
        const t = y - top
        let c = t < 1 ? C.ink : t < 7 ? C.treadTop : t < 9 ? C.treadDk : C.tread
        if (t === 27) c = C.treadDk
        else if (t === 9 || t === 28) c = C.treadLt
        else if (t > 9 && hash(x, y, 93) < 0.04) c = C.treadDk
        if (x === x0 + 1 && t >= 9 && t !== 27) c = C.treadLt
        if (x === x0 + 14 && t >= 8) c = C.treadDk
        if (x === x0 + 15 || (i === 0 && x === x0)) c = C.ink
        put(img, x, y, c)
      }
      for (let y = top + DEPTH; y < foot; y++) put(img, x, y, x === x0 + 15 ? C.ink : y < top + DEPTH + 4 ? C.brown : C.brownDk)
      // the side of the flight, down to the ground; the brick rows carry on from the wall beside it
      for (let y = foot; y < base; y++) {
        const v = y - foot, left = base - y
        let c = brick(x & 31, y - 2 * S, cells * S, 0)
        if (v < 2 || left <= 6) c = C.ink
        else if (v < 10) c = C.under
        else if (left <= 11) c = C.base
        if (left <= 4) put(img, x, y, C.ink, left > 2 ? 110 : 45)
        else put(img, x, y, c)
      }
    }
    // the part of a step's left edge that the step before does not cover
    rect(img, x0, foot - 16, x0 + 1, foot, C.ink)
    // the stacked ends under each step
    ;[[C.blue, 2], [C.rust, 5]].forEach(([c, v]) => {
      if (foot + v + 3 < base - 6) rect(img, x0 + 3, foot + v, x0 + 13, foot + v + 2, hash(i, v, 95) < 0.8 ? c : C.stain)
    })
  }
  return img
}
const mirror = (img) => img.map((line) => [...line].reverse())

/** The floor's last column beside a flight: the back rail, then the front rail with a pillar on the stairs' side. */
function landing(cells, side) {
  const fh = cells * S
  const top = draw(['e', 'w', 's', 'sw', 'se'], fh)
  return [...top, ...draw(STRAIGHT, fh, { end: side })]
}

function writeStairs() {
  const name = 'ledgestairs'
  const dir = path.join(REPO, 'project/tilesets/Outside')
  if (fs.existsSync(path.join(dir, `${name}.png`)) && !process.argv.includes('--force')) throw new Error(`${name} exists: pass --force`)
  // atlas columns: the flights (tall at 0 and 5, short at 10 and 13), then the landing columns at 15 to 18
  const width = 19 * S, height = 6 * S
  const rgba = new Uint8Array(width * height * 4)
  const tiles = {}
  const add = (col, img, solid) => {
    img.forEach((line, y) => line.forEach((p, x) => p && rgba.set(p, (y * width + col * S + x) * 4)))
    for (let ty = 0; ty < img.length / S; ty++) for (let tx = 0; tx < img[0].length / S; tx++) {
      const { polygons, movement } = solid(tx, ty)
      // z 1: above a wall face the flight stands in front of
      tiles[`${col + tx},${ty}`] = { z: 1, ...(polygons.length ? { collision: { polygons } } : {}), ...(movement ? { movement } : {}) }
    }
  }
  // Walked sideways a flight goes up or down with its steps (the Movement "Slope"), so its walls are straight lines along that
  // way, not steps: nobody is caught on them. Each column: solid behind its back edge, floor, solid from the foot of the treads down.
  const BEHIND = -1, BELOW = 54 // where the two lines are at the high end of a column, from the top of its first tile
  const along = (cells, left) => (tx, ty) => {
    const row = ty - (left ? cells - 1 - tx : tx) // from the column's first tile down
    const flip = (points) => (left ? points.map((p) => ({ x: S - p.x, y: p.y })).reverse() : points)
    const line = BELOW - S
    const polygons =
      row === 0 ? [flip([{ x: -BEHIND, y: 0 }, { x: S, y: 0 }, { x: S, y: S + BEHIND }])]
      : row === 1 ? [flip([{ x: 0, y: line }, { x: S - line, y: S }, { x: 0, y: S }])]
      : row === 2 ? [flip([{ x: 0, y: 0 }, { x: S - line, y: 0 }, { x: S, y: line }, { x: S, y: S }, { x: 0, y: S }])]
      : row > 2 ? [box(0, 0, S, S)]
      : []
    const movement = row >= 0 && row <= 2 ? { kind: 'slope', up: left ? 'right' : 'left', rise: S } : undefined
    return { polygons, movement }
  }
  const floorEnd = (tx, ty) => ({ polygons: ty === 0 ? [box(0, 0, 32, 7)] : ty === 1 ? [box(0, 24, 32, 32)] : [box(0, 0, 32, 32)] })

  const stamps = []
  let spare = 15
  for (const [size, cells, cols] of [['tall', 4, [0, 5]], ['short', 2, [10, 13]]]) {
    for (const [way, left] of [['right', false], ['left', true]]) {
      const steps = left ? mirror(flight(cells)) : flight(cells)
      const end = landing(cells, left ? 'w' : 'e')
      const col = cols[left ? 1 : 0], endCol = spare++
      add(col, steps, along(cells, left))
      add(endCol, end, floorEnd)
      const parts = [{ dx: left ? cells : 0, col: endCol, img: end }, { dx: left ? 0 : 1, col, img: steps }]
      stamps.push({ id: `${size}-${way}`, name: `Stairs ${size}, down ${way}`, w: cells + 1, h: cells + 2, parts })
    }
  }
  writePng(path.join(dir, `${name}.png`), width, height, rgba)
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ name, ...cleanTilesetMeta({ tiles }) }, null, 2) + '\n')
  console.log(`${name}: ${width} x ${height}`)
  writePatterns(name, stamps)
}

/** Each flight with its landing column as a saved pattern (the Patterns tab), replacing the ones this script made before. */
function writePatterns(name, stamps) {
  const file = path.join(REPO, 'project/tileset-settings.json')
  const settings = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : { customData: [], patterns: [] }
  const made = stamps.map(({ id, name: label, w, h, parts }) => {
    const cells = {}
    for (const { dx, col, img } of parts) {
      for (let y = 0; y < img.length / S; y++) for (let x = 0; x < img[0].length / S; x++) {
        const drawn = img.slice(y * S, (y + 1) * S).some((line) => line.slice(x * S, (x + 1) * S).some(Boolean))
        if (drawn) cells[`${dx + x},${y}`] = { tilesetId: `${name}.png`, x: col + x, y }
      }
    }
    return { id: `ledge-stairs-${id}`, name: label, size: { w, h }, cells }
  })
  settings.patterns = [...(settings.patterns ?? []).filter((p) => !p.id.startsWith('ledge-stairs-')), ...made]
  fs.writeFileSync(file, JSON.stringify(settings, null, 2) + '\n')
}

writeWall({ name: 'ledgewall-short', set: 'Ledge Walls (short)', terrain: 'Short Wall', cells: 2 })
writeWall({ name: 'ledgewall-tall', set: 'Ledge Walls (tall)', terrain: 'Tall Wall', cells: 4 })
writeStairs()
