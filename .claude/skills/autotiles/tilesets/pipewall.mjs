// Walkway with a pipe railing over a girder wall. The painted cells are the floor: a railing along the south, east and
// west edges (the north stays open), a lamp post where a side rail ends, a 4-cell face below. node <this file> [--force]
import fs from 'node:fs'
import path from 'node:path'
import { REPO, S, TEMPLATE, hash, hex, newImage, noise, writeTileset } from '../lib.mjs'

const FH = 4 * S // the face
const UP = S // room above the cell, for the lamp post
const C = {
  gold: '#98915d', goldLt: '#a09965', green: '#83876a', greenLt: '#8b8f70', seam: '#777a5e',
  ink: '#352e3b', line: '#48425a',
  cream: '#e2e39b', creamLt: '#eeeeb4', creamDk: '#c5c585', cap: '#968e5e', capDk: '#7d7753',
  body: '#7b7f69', bodyLt: '#91957a', leg: '#5d6267', legLt: '#6d7276', niche: '#4f5a5a', nicheDk: '#424a4d',
  teal: '#49a094', tealHi: '#68bbaa', tealLo: '#477488', glint: '#b9b981', sleeve: '#87594f', sleeveLt: '#9d6a5b',
  violet: '#66629b', violetDk: '#514d7c', rust: '#87574f',
  curb: '#788063', curbLt: '#858d6d', curbDk: '#6a7159', curbLo: '#565c62', strip: '#4a5356',
  slate: '#43444c', plum: '#40343e', plumDk: '#382d38', plumLt: '#493c45',
  beam: '#57516f', beamMid: '#494950', beamLo: '#4c5154', beamPit: '#403f47',
  panel: '#4a5152', panelLt: '#4e5657', panelDk: '#454b4c', shade: '#3f4043', brick: '#4e474e', brickLt: '#555a5b', crack: '#3a353b', mould: '#413c45',
  steel: '#534e69', steelLt: '#5e5f6e', steelGr: '#515a5d', steelDk: '#3e394a', rivet: '#74766f', clip: '#898c7b',
  ring: '#54585b', ringLt: '#757a78', ringDk: '#43444a', hole: '#3a3038', holeDk: '#2f2630',
  red: '#bf5540', redDk: '#8f4039', orange: '#dc9857', orangeLt: '#efc07c', white: '#d3d4b8', blue: '#5856a0', blueDk: '#434068',
}

const put = (img, x, y, c) => { if (y >= 0 && y < img.length && x >= 0 && x < img[0].length) img[y][x] = hex(c) }
const fade = (img, x, y, c, a) => { if (y >= 0 && y < img.length && x >= 0 && x < img[0].length) img[y][x] = hex(c, a) }
const rect = (img, x0, y0, x1, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) put(img, x, y, c) }
/** A box with its corners cut by `r` pixels (`top`: only the upper ones). */
function rounded(img, x0, y0, x1, y1, c, r = 1, top = false) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const dx = Math.min(x - x0, x1 - 1 - x), dy = top ? y - y0 : Math.min(y - y0, y1 - 1 - y)
    if (dx + dy >= r) put(img, x, y, c)
  }
}
/** Whether a pixel is on in an ordered dither of strength `k` (0 to 1). */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const dither = (x, y, k) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 < k

/** A few short level strokes, 2 to 4 px long: wear on an otherwise flat colour. Repeats every 32 px. */
function worn(x, y, k, salt) {
  for (let i = 0; i < 4; i++) {
    const at = (x - i + 32) % 32
    if (hash(at, y, salt) < k && i < 2 + hash(at, y, salt + 1) * 3) return true
  }
  return false
}

// ---- floor and curbs. Everything below is in cell coordinates; `o` is the image row of the cell's top ----------------
function floor(img, o) {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const gold = !(((x >> 4) + (y >> 4)) & 1), lit = (x & 15) === 0 || (y & 15) === 0 || worn(x, y, 0.012, 41)
    let c = gold ? (lit ? C.goldLt : C.gold) : lit ? C.greenLt : C.green
    if ((x & 15) === 15 || (y & 15) === 15) c = C.seam
    put(img, x, o + y, c)
  }
}

const olive = (x, y) => (worn(x, y, 0.012, 43) ? C.curbDk : worn(x, y, 0.01, 45) ? C.curbLt : C.curb)
/** The nibbled edge where the olive curb turns down into slate; the same on every tile. */
const nibble = (x) => (hash(x >> 1, 7, 44) < 0.38 ? 1 : 0)
/** The curb under the front rail, from row y0 down. */
function frontCurb(img, o, y0 = 16) {
  for (let y = y0; y < S; y++) for (let x = 0; x < S; x++) put(img, x, o + y, y < 27 - nibble(x) ? (y === 18 ? C.curbLt : olive(x, y)) : y < 31 ? C.curbLo : C.slate)
}
/** The curb under a side rail on rows y0 to y1, from the outside: ink, olive, a slate gutter, a dark line to the floor. */
function sideCurb(img, o, east, g, y0 = 0, y1 = S) {
  for (let y = y0; y < y1; y++) for (let i = 0; i < g.w; i++) {
    const c = i === 0 ? C.ink : i === 1 ? C.curbLt : i < g.c + 1 ? olive(i, y) : i < g.w - 2 ? (dither(i, y, i === g.w - 3 ? 0.5 : 0) ? C.shade : C.strip) : C.ink
    put(img, east ? S - 1 - i : i, o + y, i === g.w - 1 ? C.plumLt : c)
  }
}

// ---- the railing -----------------------------------------------------------------------------------------------------
/** The pipe along a line of points: a violet outline, teal lit from the upper left, blue in the shade. */
function pipe(img, o, points, y1 = S) {
  for (let y = -UP; y < y1; y++) for (let x = 0; x < S; x++) {
    let best = 99, nx = 0, ny = 0
    for (let i = 0; i + 1 < points.length; i++) {
      const [ax, ay] = points[i], [bx, by] = points[i + 1]
      const vx = bx - ax, vy = by - ay, len = vx * vx + vy * vy
      const t = len ? Math.max(0, Math.min(1, ((x + 0.5 - ax) * vx + (y + 0.5 - ay) * vy) / len)) : 0
      const d = Math.hypot(x + 0.5 - ax - vx * t, y + 0.5 - ay - vy * t)
      if (d < best) { best = d; nx = ax + vx * t; ny = ay + vy * t }
    }
    if (best > 3.9) continue
    const side = x + 0.5 - nx + (y + 0.5 - ny)
    put(img, x, o + y, best > 2.9 ? (side > 0 ? C.line : C.ink) : side < -1.9 ? C.tealHi : side > 1.6 ? C.tealLo : C.teal)
  }
}
const arc = (cx, cy, r, a0, a1) => Array.from({ length: 13 }, (_, i) => [cx + r * Math.cos(a0 + ((a1 - a0) * i) / 12), cy + r * Math.sin(a0 + ((a1 - a0) * i) / 12)])
/** The yellow glint on a bend. */
const glint = (img, o, x, y, west) => [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [3, 2]].forEach(([i, j]) => put(img, west ? x + i : x - i, o + y + j, C.glint))
/** A rusty sleeve on a pipe: along the front from x (w wide), or down a side around x = c. */
const sleeveH = (img, o, x, w) => { rect(img, x, o + 10, x + w, o + 16, C.sleeve); rect(img, x, o + 10, x + w, o + 12, C.sleeveLt); rect(img, x + w, o + 10, x + w + 1, o + 16, C.line) }
function sleeveV(img, o, c, y0, y1) {
  rect(img, c - 4, o + y0, c + 4, o + y1, C.ink)
  rect(img, c - 3, o + y0, c + 3, o + y1, C.sleeve); rect(img, c - 3, o + y0, c - 1, o + y1, C.sleeveLt)
}

/** The rest under the middle of a span: violet, rusty at the foot. */
function baluster(img, o) {
  rect(img, 12, o + 17, 20, o + 31, C.line)
  rect(img, 13, o + 17, 19, o + 24, C.violet); rect(img, 13, o + 17, 14, o + 24, '#7b77ad'); rect(img, 17, o + 17, 19, o + 24, C.violetDk)
  rect(img, 13, o + 24, 19, o + 31, C.rust); rect(img, 13, o + 24, 14, o + 31, C.sleeveLt); rect(img, 17, o + 24, 19, o + 31, '#6f4848')
}

/** A railing post, 20 px wide, y 0 to 35: a hood with a cream band, standing on two legs either side of an arch. */
function post(img, o, x) {
  const r = (x0, y0, x1, y1, c) => rect(img, x + x0, o + y0, x + x1, o + y1, c)
  rounded(img, x, o, x + 20, o + 32, C.ink, 4, true)
  rounded(img, x + 1, o + 1, x + 19, o + 8, C.cap, 3, true)
  r(5, 1, 15, 2, C.capDk)
  r(1, 6, 19, 8, C.cap)
  // the band, its top corners stepped
  r(3, 7, 17, 8, C.cream); r(1, 8, 19, 17, C.cream)
  r(1, 8, 2, 16, C.creamLt); r(3, 7, 17, 8, C.creamLt); r(17, 8, 19, 17, C.creamDk); r(1, 16, 19, 17, C.creamDk)
  r(1, 17, 19, 28, C.body); r(1, 17, 19, 18, C.capDk); r(1, 18, 3, 28, C.bodyLt); r(17, 18, 19, 28, '#6b6f5e')
  // the legs reach over the edge of the wall
  r(0, 28, 6, 35, C.ink); r(14, 28, 20, 35, C.ink)
  r(1, 28, 5, 34, C.leg); r(15, 28, 19, 34, C.leg); r(1, 28, 2, 34, C.legLt); r(15, 28, 16, 34, C.legLt)
  // the arch
  rounded(img, x + 5, o + 20, x + 15, o + 32, C.nicheDk, 3, true)
  rounded(img, x + 6, o + 21, x + 14, o + 32, C.niche, 2, true)
  r(12, 23, 14, 32, C.nicheDk)
}

/** The small post halfway up a side rail, with a rusty sleeve under it. */
function smallPost(img, o, c, y, ends = false) {
  if (!ends) sleeveV(img, o, c, y + 18, y + 24)
  rounded(img, c - 7, o + y, c + 7, o + y + 19, C.ink, 3, true)
  rounded(img, c - 6, o + y + 1, c + 6, o + y + 5, C.cap, 2, true)
  rect(img, c - 6, o + y + 5, c + 6, o + y + 11, C.cream); rect(img, c - 4, o + y + 4, c + 4, o + y + 5, C.creamLt)
  rect(img, c + 4, o + y + 5, c + 6, o + y + 11, C.creamDk)
  rect(img, c - 6, o + y + 11, c + 6, o + y + 18, C.body); rect(img, c - 6, o + y + 11, c - 5, o + y + 18, C.bodyLt); rect(img, c + 4, o + y + 11, c + 6, o + y + 18, C.leg)
}

/** The big lamp post that ends a side rail: a red dome in a white bracket on a violet foot, on two legs `stem` px long. */
function lamp(img, o, c, stem = 18) {
  const t = o - 28, l = c - 11
  // legs, with the pipe coming out between them
  rect(img, l + 1, t + 32, l + 21, t + 32 + stem, C.ink)
  for (const [x0, x1] of [[2, 7], [15, 20]]) {
    rect(img, l + x0, t + 32, l + x1, t + 31 + stem, C.leg)
    rect(img, l + x0, t + 32, l + x0 + 2, t + 31 + stem, C.body)
  }
  if (stem > 8) {
    rect(img, l + 7, t + 32, l + 15, t + 32 + stem, C.ink)
    sleeveV(img, o, c, 5, 14)
    rect(img, c - 3, o + 14, c + 3, t + 32 + stem, C.teal); rect(img, c - 3, o + 14, c - 2, t + 32 + stem, C.tealHi); rect(img, c + 2, o + 14, c + 3, t + 32 + stem, C.tealLo)
  }
  // foot and bracket
  rect(img, l, t + 19, l + 22, t + 33, C.ink)
  rect(img, l + 1, t + 28, l + 21, t + 32, C.blue); rect(img, l + 1, t + 28, l + 21, t + 29, '#706ebd'); rect(img, l + 1, t + 31, l + 21, t + 32, C.blueDk)
  rect(img, l + 1, t + 20, l + 21, t + 28, C.blueDk)
  rect(img, l + 1, t + 20, l + 3, t + 28, C.white); rect(img, l + 19, t + 20, l + 21, t + 28, C.white); rect(img, l + 1, t + 26, l + 21, t + 28, C.white)
  // the bowl, then the bulb in it
  const oval = (cx, cy, rx, ry, paint) => {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, d = Math.hypot(dx, dy)
      if (d <= 1) { const k = paint(dx, dy, d); if (k) put(img, x, y, k) }
    }
  }
  oval(c, t + 14, 11, 9, () => C.ink)
  oval(c, t + 14, 9.8, 7.8, (dx, dy, d) => (dy < -0.35 ? C.redDk : dy > 0.05 && dy < 0.5 && d < 0.8 ? C.orange : dy > 0.7 ? C.redDk : C.red))
  oval(c, t + 8, 7.4, 8, () => C.ink)
  oval(c, t + 8, 6.2, 6.8, (dx, dy, d) => (d > 0.8 && dx + dy > 0.5 ? C.redDk : C.red))
  rect(img, c - 3, t + 4, c + 1, t + 8, C.orange); rect(img, c - 3, t + 4, c - 1, t + 6, C.orangeLt)
}

// ---- the wall --------------------------------------------------------------------------------------------------------
/** Worn bricks: courses of `[x0, x1, v]`, each a few bricks over a dark joint with ticks hanging from it. */
function bricks(img, top, courses) {
  for (const [x0, x1, v] of courses) {
    for (let x = x0; x < x1; x++) {
      const ragged = x < x0 + 2 || x > x1 - 3
      for (let j = 0; j < 3; j++) if (!ragged && (x + v) % 9 !== 0) put(img, x, top + v + j, hash(x + v >> 3, v, 60) < 0.55 ? C.brick : C.brickLt)
      if ((x + v) % 9 === 0 && !ragged) rect(img, x, top + v, x + 1, top + v + 3, C.crack)
      put(img, x, top + v + 3, C.crack)
    }
    for (const x of [x0 + 3, x1 - 5]) rect(img, x, top + v + 4, x + 1, top + v + 6, C.shade)
  }
}

const FACES = {
  clean: [],
  middle: [[7, 25, 66], [10, 23, 71]],
  bricks: [[2, 16, 47], [3, 20, 51], [2, 12, 55], [9, 28, 90], [12, 24, 94]],
  mould: [[4, 17, 88], [6, 22, 93]],
}

function face(img, o, { girder = false, hole = false, brace = false, look = 'clean', west = false, east = false }) {
  const top = o + S
  for (let v = 0; v < FH; v++) for (let x = 0; x < S; x++) {
    let c
    if (v < 13) c = dither(x, v, (v - 5 + noise(x, 0, 4, 51) * 8 - 4) / 6) ? C.plum : C.slate // the lip melts into the dark
    else if (v < 24) c = v > 15 && v < 18 && noise(x, v, 4, 52) > 0.66 && dither(x, v, 0.5) ? C.plumLt : C.plum
    else if (v < 37) { // the upper beam: a lit violet top, a sunk middle, a green-grey foot
      // sunk all along, raised beside a girder and at the wall's ends
      const pit = girder ? x < 2 || x > 29 : !((west && x < 9) || (east && x > 22))
      const rim = girder ? x === 2 || x === 29 : (west && x === 9) || (east && x === 22)
      if (v === 24 && pit) c = C.plum
      else if (v < 28) c = pit && v > 25 ? C.beamMid : C.beam
      else if (v < 33) c = pit || rim ? (v === 28 || rim ? C.beamPit : C.beamMid) : dither(x, v, (v - 27) / 6) ? C.beamLo : C.beam
      else c = C.beamLo
      if (v === 36) c = C.shade
    } else if (v < 45 + (hash(x >> 2, 3, 53) < 0.4 ? 1 : 0)) c = C.plum
    else if (v < 98) {
      c = v < 47 ? C.panelDk : worn(x, v, 0.008, 54) ? C.panelDk : worn(x, v, 0.008, 56) ? C.panelLt : C.panel
    } else if (v < 111) c = v < 99 ? C.crack : v === 110 ? C.plumDk : C.plum
    else if (v < 118) c = v < 113 ? C.beam : dither(x, v, 0.5) && v < 115 ? C.beam : v === 117 ? C.shade : C.beamLo
    else c = v < 120 ? C.plumDk : C.plum
    if (v >= FH - 4) fade(img, x, top + v, C.ink, v < FH - 2 ? 120 : 50)
    else put(img, x, top + v, c)
  }
  bricks(img, top, FACES[look])
  if (look === 'mould') {
    for (let v = 45; v < 66; v++) for (let x = 12; x < 31; x++) {
      const d = Math.hypot((x - 25) / 9, (v - 45) / 15)
      if (dither(x, v, 1.15 - d + (noise(x, v, 8, 55) - 0.5) * 0.8)) put(img, x, top + v, C.mould)
    }
    for (const [cx, cv, r] of [[11, 56, 2.6], [17, 63, 3.2], [24, 66, 2.2]]) for (let v = -4; v <= 4; v++) for (let x = -4; x <= 4; x++) if (Math.hypot(x, v) <= r) put(img, cx + x, top + cv + v, C.mould)
  }
  if (hole) {
    const cx = 16, cy = 72
    bricks(img, top, [[1, 9, 92], [21, 30, 50]])
    for (let v = cy - 16; v <= cy + 16; v++) for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - cx, dy = v + 0.5 - cy, d = Math.hypot(dx, dy)
      if (d > 15) continue
      const light = -dx * 0.4 - dy // the ring is lit from above
      let c = C.ink
      if (d <= 13.8 && d > 10.6) c = d > 12.8 && light < 0 ? C.ringDk : light > 8 ? C.ringLt : light > -3 ? C.ring : C.ringDk
      else if (d <= 9.6) c = Math.hypot(dx, dy - 3) > 8.6 ? C.holeDk : C.hole
      put(img, x, top + v, c)
    }
  }
  if (brace) {
    for (let v = 42; v < 64; v++) for (let x = 24; x < S; x++) {
      const d = (x - 24) * 1.6 + (v - 62) // the bar climbs away from the girder
      if (d < -7 || d > 1 || v < 45) continue
      put(img, x, top + v, d < -6 || d > 0 ? C.crack : d < -4 ? '#6b6e70' : '#595b61')
    }
  }
  if (girder) drawGirder(img, top)
  if (west) { rect(img, 0, top, 1, top + FH - 4, C.ink); rect(img, 1, top + 13, 3, top + FH - 4, C.plumDk) }
  if (east) { rect(img, S - 1, top, S, top + FH - 4, C.ink); rect(img, S - 3, top + 13, S - 1, top + FH - 4, C.plumDk) }
}

/** A steel girder, 16 px wide: two flanges and a web, riveted where it crosses the beams. */
function drawGirder(img, top) {
  const x0 = 8, r = (a, v0, b, v1, c) => rect(img, x0 + a, top + v0, x0 + b, top + v1, c)
  // the shade it throws on the panel
  r(16, 37, 19, 111, C.shade); r(16, 45, 17, 98, C.plum); r(-2, 45, 0, 98, C.panelDk)
  r(0, 11, 16, FH - 1, C.ink)
  for (let v = 12; v < FH - 2; v++) for (let i = 1; i < 15; i++) {
    let c
    if (i < 5) c = v < 20 ? C.steelLt : dither(i, v, v < 40 ? (v - 20) / 24 : v < 74 ? 0.75 : Math.max(0, 0.75 - (v - 74) / 16)) ? C.steelGr : C.steel
    else if (i < 11) c = v > 44 && v < 78 && i < 8 && dither(i, v, 0.45 - Math.abs(v - 60) / 45) ? C.steelGr : C.steel
    else c = v < 45 ? C.steel : v < 68 ? C.steelGr : C.steel
    if (i === 1) c = v < 98 ? C.steelLt : c
    if (i === 14) c = C.steelDk
    put(img, x0 + i, top + v, c)
  }
  // the web is sunk at the top, between the flanges
  r(4, 11, 12, 14, C.ink); r(5, 14, 11, 19, C.beamLo); r(5, 19, 11, 21, C.steelDk)
  for (const [v0, v1] of [[21, 36], [108, 121]]) {
    r(4, v0, 12, v1, C.steelDk)
    const m = (v0 + v1) >> 1
    r(5, m - 3, 11, m + 3, C.ink); r(6, m - 2, 10, m + 2, C.rivet); r(6, m - 2, 9, m - 1, C.clip)
  }
  r(11, 44, 15, 46, C.ink) // the right flange is patched below here
  r(5, 82, 6, 101, C.steelDk); r(10, 92, 11, 103, C.steelDk) // scratches
  for (let v = 98; v < 108; v++) for (let i = 1; i < 14; i++) if (dither(i, v, 0.55 - Math.abs(v - 104) / 14)) put(img, x0 + i, top + v, C.shade)
  // the pale clip on its edge
  r(12, 66, 18, 76, C.ink); r(13, 67, 17, 75, C.clip); r(13, 73, 17, 75, C.body)
  r(0, 73, 3, 77, C.ink)
}

// ---- tiles -----------------------------------------------------------------------------------------------------------
function draw(bits, { posted = false, joint = false, ...wall } = {}) {
  const has = (b) => bits.includes(b)
  const front = !has('s'), west = !has('w'), east = !has('e'), solo = west && east
  const lamps = !has('n') && (west || east)
  const turnW = has('s') && has('w') && !has('sw'), turnE = has('s') && has('e') && !has('se')
  const o = lamps ? UP : 0
  const img = newImage(o + S + (front ? FH : turnW || turnE ? S : 0))
  const g = solo ? { w: 16, c: 8 } : { w: 24, c: 12 } // a side curb: its width, the middle of its pipe
  const cw = g.c, ce = S - g.c
  floor(img, o)
  if (front) face(img, o, { ...wall, west, east })
  const from = lamps ? 9 : 0
  if (lamps) for (const [on, x0] of [[west, 0], [east, S - g.w]]) if (on) rect(img, x0, o + 8, x0 + g.w, o + 9, C.ink)
  if (west) sideCurb(img, o, false, g, from)
  if (east) sideCurb(img, o, true, g, from)
  if (front) {
    frontCurb(img, o)
    // under a bend the olive reaches up to the pipe
    for (const [on, at] of [[west, (i) => i], [east, (i) => S - 1 - i]]) if (on) for (let y = from; y < 27; y++) { put(img, at(0), o + y, C.ink); for (let i = 1; i < cw; i++) put(img, at(i), o + y, i === 1 ? C.curbLt : olive(i, y)) }
  }

  const r = solo ? 7 : 10, y0 = lamps ? 3 : -4
  if (front) {
    const left = west ? [[cw, y0], [cw, 13 - r], ...arc(cw + r, 13 - r, r, Math.PI, Math.PI / 2)] : [[-5, 13]]
    const right = east ? [...arc(ce - r, 13 - r, r, Math.PI / 2, 0), [ce, 13 - r], [ce, y0]] : [[S + 5, 13]]
    pipe(img, o, [...left, ...right])
    const b = Math.round(r * 0.7)
    if (west) glint(img, o, cw + r - b - 1, 13 - r + b - 2, true)
    if (east) glint(img, o, ce - r + b, 13 - r + b - 2, false)
    if (!west && !east) {
      if (posted) { post(img, o, 6); sleeveH(img, o, 26, 5) } else baluster(img, o)
    }
  } else if (solo && lamps) {
    // both rails meet under one lamp
    pipe(img, o, [[cw, S + 5], [cw, 21], ...arc(cw + 7, 21, 7, Math.PI, 1.5 * Math.PI), ...arc(ce - 7, 21, 7, 1.5 * Math.PI, 2 * Math.PI), [ce, S + 5]])
  } else {
    if (west) pipe(img, o, [[cw, y0], [cw, S + 5]])
    if (east) pipe(img, o, [[ce, y0], [ce, S + 5]])
    if (joint) smallPost(img, o, west ? cw : ce, 4)
  }

  // where a side rail stops at an inner corner
  for (const [on, isEast] of [[has('n') && has('w') && !has('nw'), false], [has('n') && has('e') && !has('ne'), true]]) {
    if (!on) continue
    const c = isEast ? S - 12 : 12
    sideCurb(img, o, isEast, { w: 24, c: 12 }, 0, 20)
    rect(img, isEast ? S - 24 : 0, o + 20, isEast ? S : 24, o + 21, C.ink)
    pipe(img, o, [[c, -5], [c, 6]])
    smallPost(img, o, c, 1, true)
  }
  // where the front rail turns down: a post, its pipe coming out of the arch and over the cell below
  for (const [on, isEast] of [[turnW, false], [turnE, true]]) {
    if (!on) continue
    const x = isEast ? S - 22 : 2
    for (let y = 9; y < S; y++) for (let i = 0; i < 2; i++) put(img, isEast ? S - 1 - i : i, o + y, y < 10 ? C.ink : y < 12 ? C.tealHi : y < 15 ? C.teal : y < 16 ? C.tealLo : y < 18 ? C.line : y < 27 ? C.curb : C.curbLo)
    post(img, o, x)
    sleeveV(img, o, x + 10, 26, 38)
  }
  if (lamps) {
    const stem = front ? 5 : 18
    if (solo) lamp(img, o, 16, 5)
    else lamp(img, o, west ? cw : ce, stem)
  }
  return { img, above: o }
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
  const h = img.length / S, below = img.length - above - S
  const data = {}
  if (h > 1) {
    Object.assign(data, { size: { w: 1, h }, z: 1 })
    if (below) data.origin = { x: 0, y: below }
  }
  // collision is measured from the drawn box's top, which the room above moves up
  const polygons = collision(bits).map((p) => p.map(({ x, y }) => ({ x, y: y + above })))
  if (polygons.length) data.collision = { polygons }
  return { col, row, img, bits, data, weight }
}

const straight = TEMPLATE.find((t) => same(t.bits, STRAIGHT))
const row = 4 * SLOT
writeTileset({
  name: 'pipewall',
  terrain: { set: 'Pipe Railing', id: 'walkway', name: 'Railed Walkway', color: '#49a09c' },
  tiles: [
    ...TEMPLATE.map((t) => tile(t.x, t.y * SLOT, t.bits, {}, t === straight ? 2 : same(t.bits, WEST) || same(t.bits, EAST) ? 3 : undefined)),
    tile(0, row, STRAIGHT, { posted: true }, 1.5),
    tile(1, row, STRAIGHT, { girder: true }, 2.5),
    tile(2, row, STRAIGHT, { posted: true, girder: true }, 1.5),
    // the pipe hole: weight 0, so painting never picks it; put it by hand
    tile(3, row, STRAIGHT, { hole: true }, 0),
    tile(4, row, STRAIGHT, { hole: true, posted: true }, 0),
    tile(5, row, WEST, { joint: true }, 1),
    tile(6, row, EAST, { joint: true }, 1),
    tile(7, row, STRAIGHT, { look: 'middle' }, 1.2),
    tile(8, row, STRAIGHT, { look: 'bricks', posted: true }, 1.2),
    tile(9, row, STRAIGHT, { look: 'mould' }, 0.8),
    tile(10, row, STRAIGHT, { look: 'mould', posted: true }, 0.6),
    tile(11, row, STRAIGHT, { girder: true, brace: true }, 0.7),
  ],
})

// Six tiles of front in an even rhythm (a post every 2, a girder every 3), to stamp along an edge painted with the terrain.
const file = path.join(REPO, 'project/tileset-settings.json')
const settings = JSON.parse(fs.readFileSync(file))
const front = (id, name, cells) => ({ id: `pipewall-${id}`, name, size: { w: cells.length, h: 1 }, cells: Object.fromEntries(cells.map(([x, y], i) => [`${i},0`, { tilesetId: 'pipewall.png', x, y }])) })
const plain = [straight.x, straight.y * SLOT]
settings.patterns = [
  ...(settings.patterns ?? []).filter((p) => !p.id.startsWith('pipewall-')),
  front('front', 'Pipe wall front, 6 wide', [[8, row], [1, row], [0, row], [7, row], [2, row], [9, row]]),
  front('front-hole', 'Pipe wall front, pipe hole', [[8, row], [11, row], [4, row], [7, row], [2, row], plain]),
]
fs.writeFileSync(file, JSON.stringify(settings, null, 2) + '\n')
