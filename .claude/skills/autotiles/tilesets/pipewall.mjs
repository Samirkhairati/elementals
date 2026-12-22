// Walkway with a pipe railing over a girder wall. The painted cells are the floor: a railing along the south, east and
// west edges (the north stays open), a lamp post where a side rail ends, a 4-cell face below. node <this file> [--force]
import { S, TEMPLATE, hash, hex, mod, newImage, noise, writeTileset } from '../lib.mjs'

const FH = 4 * S // the face
const UP = S // room above the cell, for the lamp post
const C = {
  floor: '#999d66', floorB: '#8a8f66', floorLine: '#848860', floorDot: '#a6a96e',
  curb: '#818762', curbHi: '#a6ab7b', curbDk: '#60634f', ink: '#38313f', line: '#45416a',
  teal: '#49a09c', tealHi: '#7ac6b9', joint: '#a05f55', post: '#a7ab7e', postHi: '#bfc292', niche: '#666c6c', nicheDk: '#4d5258',
  cream: '#e4e59d', gold: '#b4a761', baluster: '#5f5c90', rust: '#8f5d5b',
  lip: '#403444', beam: '#5b5675', beamHi: '#726d8b', shade: '#3a323e', plaster: '#4b504f', plasterDk: '#474c4c', plasterLt: '#4f5453',
  girder: '#595477', girderHi: '#75708f', girderDk: '#46415e', rim: '#66627e', hole: '#3b2f3c',
  red: '#cd5b3d', orange: '#e99850', white: '#dcdec6',
}

const put = (img, x, y, c, a = 255) => { if (y >= 0 && y < img.length && x >= 0 && x < img[0].length) img[y][x] = hex(c, a) }
const rect = (img, x0, y0, x1, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) put(img, x, y, c) }
/** A box with its corners cut by `r` pixels. */
function rounded(img, x0, y0, x1, y1, c, r = 1) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const dx = Math.min(x - x0, x1 - 1 - x), dy = Math.min(y - y0, y1 - 1 - y)
    if (dx + dy >= r) put(img, x, y, c)
  }
}

// every drawing below is in cell coordinates; `o` is the image row of the cell's top
function floor(img, o) {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let c = ((x >> 4) + (y >> 4)) & 1 ? C.floorB : C.floor
    if (x % 16 === 0 || y % 16 === 0) c = C.floorLine
    else if (hash(x, y, 41) < 0.03) c = C.floorDot
    put(img, x, o + y, c)
  }
}

/** The low curb under the front rail. */
function frontCurb(img, o, x0 = 0, x1 = S) {
  rect(img, x0, o + 17, x1, o + 30, C.curb)
  rect(img, x0, o + 17, x1, o + 18, C.curbHi)
  rect(img, x0, o + 27, x1, o + 30, C.curbDk)
  rect(img, x0, o + 30, x1, o + 32, C.ink)
  for (let x = x0; x < x1; x++) for (let y = 19; y < 27; y++) if (hash(x, y, 43) < 0.05) put(img, x, o + y, C.curbDk)
}
/** The curb under a side rail, 20 px wide, on rows y0 to y1 of the cell. */
function sideCurb(img, o, east, y0 = 0, y1 = S) {
  for (let y = y0; y < y1; y++) for (let i = 0; i < 21; i++) {
    const x = east ? S - 1 - i : i
    if (i === 20) put(img, x, o + y, C.floorLine)
    else put(img, x, o + y, i === 0 ? C.ink : i === 1 ? C.curbHi : i >= 17 ? C.curbDk : hash(i, y, 43) < 0.05 ? C.curbDk : C.curb)
  }
}

/** The teal pipe along a line of points, 8 px thick with its outline, lit from the upper left. */
function pipe(img, o, points) {
  for (let y = -UP; y < S + 2; y++) for (let x = 0; x < S; x++) {
    let best = 99, nx = 0, ny = 0
    for (let i = 0; i + 1 < points.length; i++) {
      const [ax, ay] = points[i], [bx, by] = points[i + 1]
      const vx = bx - ax, vy = by - ay, len = vx * vx + vy * vy
      const t = len ? Math.max(0, Math.min(1, ((x + 0.5 - ax) * vx + (y + 0.5 - ay) * vy) / len)) : 0
      const d = Math.hypot(x + 0.5 - ax - vx * t, y + 0.5 - ay - vy * t)
      if (d < best) { best = d; nx = ax + vx * t; ny = ay + vy * t }
    }
    if (best > 3.6) continue
    const lit = x + 0.5 - nx + (y + 0.5 - ny) < -0.9
    put(img, x, o + y, best > 2.6 ? C.line : lit ? C.tealHi : C.teal)
  }
}
/** A quarter circle as points, from angle a0 to a1 (radians, y down). */
const arc = (cx, cy, r, a0, a1) => Array.from({ length: 13 }, (_, i) => [cx + r * Math.cos(a0 + ((a1 - a0) * i) / 12), cy + r * Math.sin(a0 + ((a1 - a0) * i) / 12)])
/** The red sleeve where the front pipe meets a post. */
const sleeve = (img, o, x) => { rect(img, x, o + 10, x + 3, o + 16, C.joint); rect(img, x, o + 10, x + 3, o + 11, C.line); rect(img, x, o + 16, x + 3, o + 17, C.line) }

/** The T-shaped rest under the middle of a span. */
function baluster(img, o) {
  rect(img, 13, o + 17, 19, o + 30, C.line)
  rect(img, 14, o + 17, 18, o + 23, C.baluster)
  rect(img, 14, o + 23, 18, o + 29, C.rust)
}

/** A railing post, 20 x 31 from (x, y): gold and cream cap, pale body with an arched niche. */
function post(img, o, x, y = 1) {
  rounded(img, x, o + y, x + 20, o + y + 31, C.line, 4)
  rounded(img, x + 2, o + y + 2, x + 18, o + y + 14, C.cream, 3)
  rect(img, x + 4, o + y + 2, x + 16, o + y + 5, C.gold)
  rect(img, x + 2, o + y + 11, x + 18, o + y + 12, C.gold)
  rect(img, x + 2, o + y + 14, x + 18, o + y + 29, C.post)
  rect(img, x + 3, o + y + 14, x + 5, o + y + 29, C.postHi)
  rect(img, x + 15, o + y + 14, x + 18, o + y + 29, C.curb)
  rounded(img, x + 6, o + y + 18, x + 14, o + y + 29, C.niche, 3)
  rect(img, x + 7, o + y + 26, x + 13, o + y + 29, C.nicheDk)
}

/** The bigger post at the end of a side rail: a red dome on a white band and a violet foot, 44 px tall. */
function lamp(img, o, x) {
  const y = o - 14
  rounded(img, x + 3, y + 26, x + 19, y + 44, C.ink, 3)
  rounded(img, x + 5, y + 28, x + 17, y + 42, C.baluster, 2)
  rect(img, x + 6, y + 28, x + 9, y + 42, C.girderHi)
  rounded(img, x, y + 19, x + 22, y + 30, C.ink, 3)
  rounded(img, x + 2, y + 21, x + 20, y + 28, C.white, 2)
  rect(img, x + 2, y + 26, x + 20, y + 28, C.post)
  rounded(img, x + 1, y, x + 21, y + 21, C.ink, 7)
  rounded(img, x + 3, y + 2, x + 19, y + 19, C.red, 6)
  rounded(img, x + 5, y + 4, x + 12, y + 10, C.orange, 2)
  rect(img, x + 3, y + 14, x + 19, y + 17, C.orange)
  rect(img, x + 6, y + 5, x + 8, y + 7, C.white)
}

/** A little collar on a side pipe, or the stub that ends it. */
function collar(img, o, x, y) {
  rounded(img, x, o + y, x + 12, o + y + 13, C.line, 3)
  rounded(img, x + 2, o + y + 2, x + 10, o + y + 8, C.cream, 2)
  rect(img, x + 2, o + y + 8, x + 10, o + y + 11, C.post)
}

function face(img, o, { girder = false, hole = false, west = false, east = false }) {
  const top = o + S
  for (let v = 0; v < FH; v++) for (let x = 0; x < S; x++) {
    let c = C.plaster
    const n = noise(x, v, 8, 45), h = hash(x, v, 46)
    if (n > 0.68 || h > 0.985) c = C.plasterLt
    else if (n < 0.3 || h < 0.03) c = C.plasterDk
    // dark cracks, then the two beams with their shadows
    if (v > 44 && v % 7 === 3 && x > 2 && x < 29 && hash((x + (v >> 3) * 5) >> 3, v, 47) < 0.07) c = C.shade
    if (v < 2) c = C.ink
    else if (v < 14) c = hash(x >> 1, v >> 1, 48) < 0.06 ? C.shade : C.lip
    else if (v < 16) c = C.ink
    else if (v < 19) c = C.beamHi
    else if (v < 26) c = hash(x >> 2, v >> 1, 49) < 0.12 ? C.girderDk : C.beam
    else if (v < 28) c = C.ink
    else if (v < 40 + (noise(x, 0, 8, 50) > 0.55 ? 2 : 0)) c = C.shade
    else if (v >= 90 && v < 100) c = C.lip
    else if (v >= 100 && v < 103) c = C.beamHi
    else if (v >= 103 && v < 107) c = C.girderDk
    else if (v >= 107 && v < 110) c = C.shade
    if (v >= FH - 8 && v < FH - 4) c = C.lip
    else if (v >= FH - 4) { put(img, x, top + v, C.ink, v < FH - 2 ? 120 : 50); continue }
    put(img, x, top + v, c)
  }
  if (hole) {
    const cx = 16, cy = 66
    for (let v = cy - 15; v <= cy + 15; v++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x + 0.5 - cx, v + 0.5 - cy)
      if (d > 14) continue
      const lit = v < cy
      put(img, x, top + v, d > 12.6 ? C.ink : d > 9.5 ? (lit ? C.beamHi : C.rim) : d > 8.2 ? C.ink : v < cy - 3 ? C.ink : C.hole)
    }
    // a drip below the mouth
    rect(img, 13, top + cy + 14, 19, top + cy + 22, C.shade)
  }
  if (girder) {
    for (let v = 8; v < FH; v++) {
      // its shadow on the wall
      for (let x = 7; x < 25; x++) if (x < 10 || x >= 22) {
        const p = img[top + v]?.[x]
        if (p && p[3] === 255) img[top + v][x] = [0, 1, 2].map((i) => Math.round(p[i] * (x === 9 || x === 22 || x === 23 ? 0.6 : 0.8))).concat(255)
      }
      for (let x = 10; x < 22; x++) put(img, x, top + v, x === 10 || x === 21 || v < 10 || v >= FH - 2 ? C.ink : x < 13 ? C.girderHi : x > 18 ? C.girderDk : C.girder)
    }
    for (const v of [15, 58, 104]) {
      rect(img, 14, top + v, 18, top + v + 4, C.girderDk)
      rect(img, 15, top + v, 17, top + v + 2, C.rim)
    }
  }
  for (const [open, x] of [[west, 0], [east, S - 2]]) if (open) rect(img, x, top, x + 2, top + FH - 4, C.ink)
}

function draw(bits, { posted = false, girder = false, hole = false, joint = false } = {}) {
  const has = (b) => bits.includes(b)
  const front = !has('s'), west = !has('w'), east = !has('e')
  // a side rail ends (at the top) where nothing is north of it
  const lamps = !has('n') && (west || east)
  const above = lamps ? UP : 0
  const img = newImage(above + S + (front ? FH : 0))
  const o = above
  floor(img, o)
  if (front) face(img, o, { girder, hole, west, east })
  if (west) sideCurb(img, o, false, lamps ? 16 : 0)
  if (east) sideCurb(img, o, true, lamps ? 16 : 0)
  if (front) frontCurb(img, o)

  // the pipe: down a side, round the corner, along the front
  const solo = west && east
  const r = solo ? 6 : 10, y0 = lamps ? 18 : -2
  const eastX = S - 10
  if (front) {
    const left = west ? [[10, y0], [10, 13 - r], ...arc(10 + r, 13 - r, r, Math.PI, Math.PI / 2)] : [[-4, 13]]
    const right = east ? [...arc(eastX - r, 13 - r, r, Math.PI / 2, 0), [eastX, y0]] : [[S + 4, 13]]
    pipe(img, o, [...left, ...right])
    if (!west && !east) {
      if (posted) { post(img, o, 6); sleeve(img, o, 3); sleeve(img, o, 26) }
      else baluster(img, o)
    }
  } else {
    if (west) pipe(img, o, [[10, y0], [10, S + 4]])
    if (east) pipe(img, o, [[eastX, y0], [eastX, S + 4]])
  }
  if (joint && !front) {
    if (west) collar(img, o, 4, 10)
    if (east) collar(img, o, S - 16, 10)
  }

  // corners where the rail turns inwards
  if (has('n') && has('w') && !has('nw')) { sideCurb(img, o, false, 0, 12); pipe(img, o, [[10, -4], [10, 4]]); collar(img, o, 4, 2) }
  if (has('n') && has('e') && !has('ne')) { sideCurb(img, o, true, 0, 12); pipe(img, o, [[eastX, -4], [eastX, 4]]); collar(img, o, S - 16, 2) }
  for (const [turns, x] of [[has('s') && has('w') && !has('sw'), 0], [has('s') && has('e') && !has('se'), S - 20]]) {
    if (!turns) continue
    rect(img, x, o + 30, x + 20, o + 32, C.ink)
    post(img, o, x)
  }

  if (lamps) {
    if (west) lamp(img, o, solo ? 5 : 0)
    else lamp(img, o, S - 22)
  }
  return { img, above }
}

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]

/** The rails and the face block; the floor, and the open north, are walkable. */
function collision(bits) {
  const has = (b) => bits.includes(b)
  const out = []
  if (!has('s')) out.push(box(0, 16, 32, 32 + FH))
  if (!has('w')) out.push(box(0, 0, 12, 32))
  if (!has('e')) out.push(box(20, 0, 32, 32))
  if (has('n') && has('w') && !has('nw')) out.push(box(0, 0, 12, 12))
  if (has('n') && has('e') && !has('ne')) out.push(box(20, 0, 32, 12))
  if (has('s') && has('w') && !has('sw')) out.push(box(0, 16, 20, 32))
  if (has('s') && has('e') && !has('se')) out.push(box(12, 16, 32, 32))
  return out
}

const SLOT = 6 // cells a slot has in the picture: one above, the floor, the face
const same = (a, b) => a.length === b.length && a.every((bit) => b.includes(bit))
const STRAIGHT = ['n', 'e', 'w', 'nw', 'ne']
const WEST = ['n', 'ne', 'e', 'se', 's'], EAST = ['n', 'nw', 'w', 'sw', 's']

function tile(col, row, bits, options, weight) {
  const { img, above } = draw(bits, options)
  const h = img.length / S
  const data = {}
  if (h > 1) {
    Object.assign(data, { size: { w: 1, h }, z: 1 })
    if (img.length > above + S) data.origin = { x: 0, y: FH }
  }
  // collision is measured from the drawn box's top, which the room above moves up
  const polygons = collision(bits).map((p) => p.map(({ x, y }) => ({ x, y: y + above })))
  if (polygons.length) data.collision = { polygons }
  return { col, row, img, bits, data, weight }
}

const straight = TEMPLATE.find((t) => same(t.bits, STRAIGHT))
const tiles = TEMPLATE.map((t) => tile(t.x, t.y * SLOT, t.bits, {}, t === straight ? 3 : same(t.bits, WEST) || same(t.bits, EAST) ? 4 : undefined))
const row = 4 * SLOT
tiles.push(
  tile(0, row, STRAIGHT, { posted: true }, 3),
  tile(1, row, STRAIGHT, { girder: true }, 2),
  tile(2, row, STRAIGHT, { posted: true, girder: true }, 2),
  // the pipe hole: weight 0, so painting never picks it; put it by hand
  tile(3, row, STRAIGHT, { hole: true }, 0),
  tile(4, row, STRAIGHT, { hole: true, posted: true }, 0),
  tile(5, row, WEST, { joint: true }, 1),
  tile(6, row, EAST, { joint: true }, 1),
)

writeTileset({ name: 'pipewall', terrain: { set: 'Pipe Railing', id: 'walkway', name: 'Railed Walkway', color: '#49a09c' }, tiles })
