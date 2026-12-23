// Walkway with a pipe railing over a girder wall. The painted cells are the floor: a railing along the south, east and
// west edges (the north stays open), a lamp post where a side rail ends, a 4-cell face below. node <this file> [--force]
import fs from 'node:fs'
import path from 'node:path'
import { COLS, REPO, S, TEMPLATE, hash, hex, newImage, noise, writeTileset } from '../lib.mjs'
import { FLOOR_VARIANTS, stoneAt, worn } from '../parts/pipeStone.mjs'

const FH = 4 * S // the face
const UP = S // room above the cell, for the lamp post
const C = {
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

// ---- floor and curbs. Everything below is in cell coordinates; `o` is the image row of the cell's top ----------------
const floor = (img, o) => { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) put(img, x, o + y, stoneAt(x, y)) }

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
function lamp(img, o, c, stem = 18, drop = 0) {
  const t = o - 28 + drop, l = c - 11
  // legs, with the pipe coming out between them
  rect(img, l + 1, t + 32, l + 21, t + 32 + stem, C.ink)
  for (const [x0, x1] of [[2, 7], [15, 20]]) {
    rect(img, l + x0, t + 32, l + x1, t + 31 + stem, C.leg)
    rect(img, l + x0, t + 32, l + x0 + 2, t + 31 + stem, C.body)
  }
  if (drop) {
    rect(img, l + 7, t + 32, l + 15, o + S - 2, C.body); rect(img, l + 7, t + 32, l + 15, t + 35, C.nicheDk)
    rounded(img, l + 7, o + 17, l + 15, o + S, C.nicheDk, 2, true); rounded(img, l + 8, o + 18, l + 13, o + S, C.niche, 1, true)
    rect(img, l + 7, o + S, l + 15, t + 32 + stem, P.dk)
  } else if (stem > 8) {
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
// Four depths, lit from the upper left: girders in front, then the beams, the brick panel at the back, dark gaps between.
// Each part throws its shade on what is behind it. A wall is drawn `w` px wide and cut into tiles: 32 for one that joins
// any other, 96 for a whole bay (a girder and the panel after it), whose marks run over the tile edges. Every wall is
// plain at x = 0 and x = w, so all of them meet.
const V = { ink: '#2b2530', deep: '#3a3646', dk: '#454156', mid: '#56516e', lt: '#67627f', hi: '#827d99' } // violet steel
const G = { ink: '#2f3337', deep: '#3a4144', dk: '#444c4e', mid: '#505b5a', lt: '#5e6967', hi: '#75817c' } // green-grey
const P = { ink: '#281f2a', deep: '#31262f', dk: '#392d37', mid: '#42353f', lt: '#4e404a', hi: '#5c4d56' } // the dark gaps
const L = { deep: '#383842', dk: '#3f404a', mid: '#474953', lt: '#535661' } // slate lip
const PANEL = { base: '#4a5251', cool: '#495155', warm: '#4b534f', dk: '#424949', lt: '#535d5c' }

/** A piece of wall as rows of colours, `FH` tall. */
function wall(w, { girders = [], marks = [], west = false, east = false } = {}) {
  const px = Array.from({ length: FH }, () => Array(w).fill(P.mid))
  const at = (x, v, c) => { if (x >= 0 && x < w && v >= 0 && v < FH) px[v][x] = c }
  const fill = (x0, v0, x1, v1, c) => { for (let v = v0; v < v1; v++) for (let x = x0; x < x1; x++) at(x, v, c) }
  // how far x is into a raised beam end: beside a girder, or at the wall's own ends
  const raised = (x) => girders.some((g) => x >= g - 7 && x < g + 16 + (w > S ? 14 : 6)) || (west && x < 10) || (east && x >= w - 10)

  // the lip melting into the gap, with scuffs
  for (let v = 0; v < 24; v++) for (let x = 0; x < w; x++) {
    const k = (v - 5 - noise(x, 0, 4, 51) * 6) / 5
    let c = dither(x, v, k) ? P.mid : v < 1 ? L.deep : v < 3 ? L.lt : v < 7 ? L.mid : L.dk
    if (v > 20) c = P.dk
    if (v > 22) c = P.deep
    at(x, v, c)
  }
  // the upper beam: raised ends lit along the top, a sunk middle
  for (let x = 0; x < w; x++) {
    const up = raised(x)
    const rows = up
      ? [V.hi, V.lt, V.lt, V.mid, 'a', 'b', G.lt, G.mid, G.mid, G.mid, G.dk, G.deep, P.ink]
      : [P.deep, P.deep, L.lt, G.lt, G.dk, V.ink, L.deep, L.dk, L.dk, L.mid, L.mid, G.mid, G.lt, G.deep]
    rows.forEach((c, i) => at(x, 23 + i, c === 'a' ? (dither(x, i, 0.3) ? G.mid : V.mid) : c === 'b' ? (dither(x, i, 0.65) ? G.mid : V.mid) : c))
    if (up !== raised(x + 1) && x + 1 < w) { // the step between them: a lit edge, then shade in the recess
      const a = up ? x : x + 1, b = up ? x + 1 : x
      fill(a, 25, a + 1, 34, up ? V.deep : V.hi)
      fill(b, 28, b + 1, 34, V.ink)
      at(b + (up ? 1 : -1), 28, G.dk)
      fill(Math.min(b, b + (up ? 5 : -5)) + 1, 31, Math.max(b, b + (up ? 5 : -5)), 32, L.deep)
    }
  }
  // its shade on the panel, and the panel
  for (let v = 36; v < 99; v++) for (let x = 0; x < w; x++) {
    if (v === 36 && !raised(x)) continue
    let c = PANEL.base
    const n = noise(x, v, 2, 71)
    if (n > 0.66) c = PANEL.cool
    else if (n < 0.34) c = PANEL.warm
    if (worn(x, v, 0.005, 54)) c = PANEL.dk
    else if (worn(x, v, 0.005, 56)) c = PANEL.lt
    const edge = 44 + (hash(x >> 2, 3, 53) < 0.4 ? 1 : 0)
    if (v < 39) c = P.ink
    else if (v < 42) c = P.deep
    else if (v < edge) c = P.dk
    else if (v < edge + 2) c = G.deep
    else if (dither(x, v, (edge + 8 - v) / 9)) c = PANEL.dk
    if (v === 97) c = G.deep
    if (v === 98) c = P.ink
    at(x, v, c)
  }
  // the lower gap and beam, and the foot
  for (let x = 0; x < w; x++) {
    for (let v = 99; v < FH; v++) at(x, v, v < 101 ? P.dk : v < 108 ? P.mid : v < 111 ? P.dk : v < 119 ? P.mid : v < 121 ? P.ink : P.dk)
    ;[V.hi, V.lt, 'a', 'b', G.mid, G.dk, G.deep].forEach((c, i) => at(x, 111 + i, c === 'a' ? (dither(x, i, 0.35) ? G.lt : V.mid) : c === 'b' ? (dither(x, i, 0.7) ? G.mid : V.mid) : c))
    at(x, 118, P.ink)
  }

  const kit = { px, at, fill, w }
  for (const [what, ...args] of marks) MARKS[what](kit, ...args)

  // the girders, and the shade they throw to their right (and a little to their left)
  for (const g of girders) {
    for (let v = 24; v < FH - 4; v++) {
      const deepV = v >= 39 && v < 111
      for (let i = 0; i < 9; i++) {
        const x = g + 16 + i, p = px[v][x]
        if (!p) continue
        if (i < (deepV ? 4 : 2)) at(x, v, deepV ? P.deep : mix(p, P.ink, 0.6))
        else if (deepV ? dither(x, v, i < 6 ? 0.75 : 0.35) : i < 4 && dither(x, v, 0.5)) at(x, v, mix(p, P.ink, 0.42))
      }
      if (deepV) for (let i = 1; i < 5; i++) if (px[v][g - i] && dither(g - i, v, i < 3 ? 0.7 : 0.3)) at(g - i, v, mix(px[v][g - i], P.ink, 0.35))
    }
    girder(kit, g)
  }
  // the wall's own ends: a dark line and a worn, lit corner
  for (const [on, x, i] of [[west, 0, 1], [east, w - 1, -1]]) {
    if (!on) continue
    for (let v = 0; v < FH - 4; v++) {
      at(x, v, P.ink)
      if (v >= 45 && v < 97) { at(x + i, v, west ? G.lt : G.deep); if (hash(v >> 2, 5, 72) < 0.4) at(x + 2 * i, v, west ? PANEL.lt : PANEL.dk) }
    }
  }
  return px
}
/** Two colours mixed, `k` of the second. */
const mix = (a, b, k) => { const p = hex(a), q = hex(b); return '#' + [0, 1, 2].map((i) => Math.round(p[i] + (q[i] - p[i]) * k).toString(16).padStart(2, '0')).join('') }

const MARKS = {
  /** Bare brick: courses of [x, v, widths], a width below 0 a plum brick. Each brick is lit on top; joints are dark. */
  brick({ at, fill }, courses) {
    for (const [x0, v, widths] of courses) {
      let x = x0
      for (const n of widths) {
        const len = Math.abs(n), [hi, mid, lo] = n < 0 ? [P.hi, P.lt, P.mid] : [G.hi, G.lt, G.mid]
        fill(x, v, x + len, v + 1, hi); fill(x, v + 1, x + len, v + 3, mid); fill(x, v + 3, x + len, v + 4, lo)
        fill(x + len, v, x + len + 1, v + 4, P.deep)
        x += len + 1
      }
      // the joint runs on past the bricks and breaks up
      fill(x0 - 2, v + 4, x + 1, v + 5, P.deep)
      for (const [a, b] of [[x0 - 6, x0 - 4], [x + 2, x + 5], [x + 7, x + 8]]) fill(a, v + 4, b, v + 5, PANEL.dk)
    }
  },
  /** Cracks: a joint with ticks hanging from it. */
  crack({ at, fill }, x0, x1, v, ticks = []) {
    fill(x0, v, x1, v + 1, P.dk); fill(x0 - 4, v, x0 - 1, v + 1, PANEL.dk); fill(x1 + 1, v, x1 + 4, v + 1, PANEL.dk)
    fill(x0 + 1, v + 1, x1 - 1, v + 2, PANEL.lt)
    for (const x of ticks) { fill(x, v + 1, x + 1, v + 4, P.dk); at(x, v + 4, PANEL.dk) }
  },
  /** Bricks showing in the dark gap: only their lit tops. */
  ghost({ fill }, list) { for (const [x, v, n] of list) { fill(x, v, x + n, v + 1, P.hi); fill(x, v + 1, x + n, v + 3, P.lt) } },
  /** A pale scuff on the lip. */
  scuff({ at }, x0, x1, v) { for (let x = x0; x < x1; x++) for (let j = 0; j < 3; j++) if (hash((x + j * 3) >> 2, v + j, 73) < 0.95 * (1 - Math.abs((2 * (x - x0)) / (x1 - x0) - 1)) - j * 0.1) at(x, v + j, j === 1 ? L.dk : P.hi) },
  /** Mould creeping down from the gap (x, reach across and down), and round spots of it [x, v, r]. */
  mould({ at }, cx, rx, rv, spots) {
    for (let v = 43; v < 44 + rv; v++) for (let x = cx - rx; x <= cx + rx; x++) {
      // thick at the top, breaking up into drops further down
      const d = Math.hypot((x - cx) / rx, (v - 43) / rv) + (hash(x >> 1, v >> 1, 55) - 0.5) * 0.5
      if (d < 0.5) at(x, v, hash(x >> 1, v >> 1, 57) < 0.25 ? L.deep : P.mid)
      else if (d < 0.8) at(x, v, hash(x >> 1, v >> 1, 58) < 0.35 ? P.lt : L.deep)
      else if (d < 1.05 && dither(x, v, 0.5)) at(x, v, G.deep)
    }
    // the spots: soft, darkest at the upper left, a lit edge below
    for (const [sx, sv, r] of spots) for (let v = -r - 1; v <= r + 2; v++) for (let x = -r - 2; x <= r + 2; x++) {
      const d = Math.hypot(x * 0.9, v) + (hash(sx + x, sv + v, 59) - 0.5) * 0.7
      if (d <= r) at(sx + x, sv + v, x + v < -r * 0.5 ? L.deep : L.dk)
      else if (d <= r + 1.1) at(sx + x, sv + v, x + v > 0 ? PANEL.lt : PANEL.dk)
    }
  },
  /** A strut from the girder's edge (x, v) up to the beam, with its shade under it. */
  strut({ at }, x0, v0) {
    for (let v = 37; v <= v0 + 10; v++) for (let x = x0; x < x0 + 40; x++) {
      const d = v - (v0 - (x - x0)) // rows below the bar's top edge
      if (d < 0 || d > 11 || v < 37) continue
      if (d > 7 && (v < 46 || v > 96)) continue
      at(x, v, d === 0 || d === 7 ? P.ink : d === 1 ? G.hi : d < 3 ? G.lt : d === 3 ? G.deep : d < 6 ? G.mid : d === 6 ? G.dk : d < 10 ? PANEL.dk : dither(x, v, 0.5) ? PANEL.dk : PANEL.base)
    }
  },
  /** A drain pipe standing out of the wall. */
  hole({ at, w }, cx, cv, r) {
    for (let v = cv - r - 2; v < cv + r + 9 && v < 97; v++) for (let x = cx - r - 2; x < cx + r + 8; x++) {
      const dx = x + 0.5 - cx, dy = v + 0.5 - cv, d = Math.hypot(dx, dy), sh = Math.hypot(dx - 4, dy - 5)
      const light = (-dx * 0.7 - dy) / r
      let c
      if (d <= r) {
        if (d > r - 1.1) c = P.ink
        else if (d > r - 2.3) c = light > 0.5 ? G.hi : light > -0.2 ? G.lt : G.dk
        else if (d > r - 4.3) c = light > 0.75 ? '#97a39b' : light > 0.2 ? G.lt : light > -0.5 ? G.mid : G.dk
        else if (d > r - 5.3) c = light > 0 ? G.deep : G.lt // the inner lip turns away from the light
        else if (d > r - 6.3) c = P.ink
        else c = Math.hypot(dx - 1.5, dy - 3) > r - 7 ? P.ink : Math.hypot(dx + 1, dy + 7) > r * 0.72 ? P.mid : P.deep
      } else if (sh <= r) c = sh > r - 1.5 && !dither(x, v, 0.5) ? null : PANEL.dk
      if (c && d > r) c = d < r + 2 ? G.deep : c
      if (c && x < w) at(x, v, c)
    }
    // damp under it
    for (let v = cv + r; v < 97; v++) for (let x = cx - 4; x < cx + 5; x++) if (dither(x, v, 0.55 - Math.abs(x - cx) / 12)) at(x, v, G.deep)
  },
}

/** A steel girder, 16 px wide from x: two lit flanges, the web sunk between them, bolted where it crosses the beams. */
function girder({ at, fill, w }, x0) {
  const r = (a, v0, b, v1, c) => fill(x0 + a, v0, x0 + b, v1, c)
  const steel = [P.ink, V.hi, V.lt, V.mid, V.deep, V.dk, V.mid, V.mid, V.mid, V.mid, V.dk, V.hi, V.lt, V.mid, V.deep, P.ink]
  const bare = [P.ink, G.hi, G.lt, G.lt, G.deep, G.dk, G.mid, G.mid, G.lt, G.mid, G.dk, G.hi, G.lt, G.mid, G.deep, P.ink]
  // where the paint is gone: columns i0 to i1, rows v0 to v1, ends cut on the slant
  const patches = [[1, 4, 36, 62, 1], [5, 10, 58, 80, -1], [11, 14, 45, 66, 1], [1, 3, 84, 92, -1], [12, 14, 88, 98, 1]]
  for (let v = 11; v < FH - 1; v++) for (let i = 0; i < 16; i++) {
    let c = steel[i]
    for (const [i0, i1, v0, v1, lean] of patches) {
      const off = lean * (i - i0) * 1.4
      if (i >= i0 && i <= i1 && v >= v0 + off && v < v1 + off && (v > v0 + off + 3 || dither(i, v, 0.6)) && (v < v1 + off - 4 || dither(i, v, 0.5))) c = bare[i]
    }
    // the lip above keeps the top in shade; the foot is darker too
    if (v < 24 && i > 3 && i < 11) c = V.deep
    if (v > 118) c = i === 0 || i === 15 ? c : mix(c, P.ink, 0.35)
    at(x0 + i, v, c)
  }
  // the open top
  r(0, 11, 16, 12, P.ink); r(1, 12, 4, 17, G.hi); r(2, 13, 4, 17, G.lt); r(11, 12, 15, 17, G.lt); r(11, 12, 12, 17, G.hi)
  r(4, 11, 11, 14, P.ink); r(4, 14, 11, 18, G.mid); r(4, 14, 11, 15, G.hi); r(4, 18, 11, 20, V.ink)
  // bolt plates
  for (const [v0, v1] of [[21, 36], [108, 121]]) {
    const m = (v0 + v1) >> 1
    r(4, v0, 11, v1, V.deep); r(4, v1 - 1, 11, v1, V.ink); r(10, v0, 11, v1, V.dk)
    r(5, m - 3, 11, m + 3, P.ink); r(6, m - 2, 10, m + 2, '#8d9187'); r(6, m - 2, 10, m - 1, '#b9bdab'); r(6, m - 2, 7, m + 1, '#b9bdab'); r(9, m, 10, m + 2, G.lt)
  }
  // a seam in the right flange, a nick in the left one
  r(11, 43, 16, 45, P.ink); r(12, 45, 14, 46, G.hi)
  r(0, 75, 3, 79, P.ink); r(3, 76, 4, 78, V.ink)
  // the clip on its edge, with its own shade
  if (x0 + 19 <= w) { // no room for it on a girder at the wall's right end
    r(12, 67, 19, 78, P.ink); r(13, 68, 18, 76, '#8b8f80'); r(13, 68, 18, 69, '#c0c3ae'); r(13, 68, 14, 76, '#b2b5a1'); r(17, 69, 18, 76, G.mid); r(13, 75, 18, 76, G.mid)
    r(12, 78, 18, 80, V.ink)
  }
  // scratches and a belt of grime above the lower plate
  r(5, 84, 6, 98, V.ink); r(6, 86, 7, 95, V.lt); r(9, 94, 10, 104, V.ink)
  for (let v = 97; v < 108; v++) for (let i = 1; i < 15; i++) if (hash(i >> 1, v, 74) < 1.15 - Math.abs(v - 104) / 5) at(x0 + i, v, i > 3 && i < 11 ? V.ink : i === 1 || i === 11 ? G.dk : L.deep)
  r(1, 107, 4, 108, P.ink); r(1, 108, 4, 110, G.hi)
}

// One tile wide: any of them can stand beside any other.
const LOOKS = {
  clean: { marks: [['scuff', 6, 26, 14]] },
  middle: { marks: [['brick', [[10, 66, [6, -7]]]], ['crack', 9, 24, 75, [13, 21]], ['ghost', [[8, 101, 7]]]] },
  bricks: { marks: [['brick', [[5, 47, [8, -6]], [3, 52, [-5, 9]], [8, 91, [-6, 7]]]], ['scuff', 4, 24, 16], ['ghost', [[6, 101, 8], [17, 101, 6]]]] },
  mould: { marks: [['mould', 18, 11, 17, [[8, 57, 3], [15, 65, 3], [24, 62, 2]]], ['brick', [[8, 91, [7, -5]]]]] },
  girder: { girders: [8] },
  brace: { girders: [8], marks: [['scuff', 2, 30, 15]] },
  hole: { marks: [['hole', 15, 70, 14]] },
}
// Three tiles wide, a girder first: the stretches of the ready-made fronts.
const BAYS = {
  worn: { girders: [8], marks: [
    ['brick', [[27, 47, [9, -8]], [30, 52, [11, 8]]]], ['crack', 31, 44, 57, [35, 41]],
    ['mould', 82, 12, 19, [[66, 53, 3], [69, 63, 4], [80, 68, 4], [59, 48, 2]]],
    ['brick', [[52, 69, [5, -11]]]], ['crack', 48, 70, 78, [54, 65]],
    ['brick', [[40, 91, [-10, 9, 6]]]], ['ghost', [[37, 101, 10], [49, 101, 9]]], ['scuff', 44, 84, 15], ['scuff', 50, 72, 11]] },
  patched: { girders: [8], marks: [
    ['mould', 34, 9, 10, [[44, 53, 2]]], ['brick', [[62, 47, [-8, 10, -5]], [66, 52, [9, 8]]]], ['crack', 64, 80, 57, [70, 77]],
    ['crack', 38, 52, 72, [43]], ['brick', [[36, 77, [8, -6]]]], ['crack', 70, 86, 82, [75, 82]],
    ['brick', [[70, 91, [8, -9]]]], ['ghost', [[60, 101, 9], [71, 101, 11]]], ['scuff', 34, 60, 14]] },
  drain: { girders: [8], marks: [
    ['brick', [[46, 47, [-9, 7]], [44, 52, [7, -5]]]], ['strut', 24, 62], ['crack', 32, 42, 74, [36]],
    ['hole', 70, 71, 18], ['brick', [[34, 91, [8, 9]]]], ['ghost', [[34, 101, 9], [46, 101, 8]]], ['scuff', 52, 84, 15]] },
}
const walls = new Map()
const wallOf = (key, w, spec) => { if (!walls.has(key)) walls.set(key, wall(w, spec)); return walls.get(key) }

function face(img, o, { look = 'clean', bay = '', part = 0, posted = false, west = false, east = false }) {
  const top = o + S
  // a girder closes the wall at its ends; a wall one tile wide has one in the middle
  const girders = bay ? (part ? [] : [8]) : west && east ? [8] : west ? [0] : east ? [S - 16] : (LOOKS[look].girders ?? [])
  const px = bay ? wallOf(bay, 3 * S, BAYS[bay]) : wallOf(`${look}${west}${east}`, S, { ...LOOKS[look], ...(west || east ? { marks: [] } : {}), girders, west: west && east, east: west && east })
  for (let v = 0; v < FH; v++) for (let x = 0; x < S; x++) {
    if (v >= FH - 4) fade(img, x, top + v, P.ink, v < FH - 2 ? 130 : 60)
    else put(img, x, top + v, px[v][x + part * S])
  }
  // a girder stands on the ground, in front of the wall's foot
  for (const g of girders) for (let v = FH - 4; v < FH - 1; v++) for (let x = g; x < g + 16; x++) put(img, x, top + v, px[v][x + part * S])
  // the shade of a railing post on the lip
  if (posted) { rect(img, 12, top, 20, top + 3, P.dk); for (const x of [7, 21]) { rect(img, x, top + 3, x + 6, top + 5, L.deep); rect(img, x + 1, top + 5, x + 5, top + 6, P.dk) } }
}

// ---- tiles -----------------------------------------------------------------------------------------------------------
/** The curb of a railing one tile wide, over the whole tile: olive with the pipe's slate channel down the middle. */
function laneCurb(img, o, y0 = 0, y1 = S, channel = y1) {
  for (let y = y0; y < y1; y++) for (let x = 0; x < S; x++) {
    const inside = x > 9 && x < 22 && y < channel
    put(img, x, o + y, x === 0 || x === S - 1 ? C.ink : inside ? (x === 10 ? C.ink : x === 11 ? C.shade : C.strip) : x === 1 || x === 22 ? C.curbLt : x === S - 2 ? C.curbDk : olive(x, y))
  }
}
/** The front rail and its curb on columns x0 to x1, beside a post. */
function railSpan(img, o, x0, x1) {
  for (let y = 9; y < S; y++) for (let x = x0; x < x1; x++) put(img, x, o + y, y < 10 ? C.ink : y < 12 ? C.tealHi : y < 15 ? C.teal : y < 16 ? C.tealLo : y < 18 ? C.line : y < 27 - nibble(x) ? olive(x, y) : y < 31 ? C.curbLo : C.slate)
}

/**
 * Which rails meet in a tile. A rail down an open side runs along a wide floor (its pipe 12 px from the edge) or on a
 * strip one tile wide (its pipe in the middle, 16). Which one, at the tile's upper and lower edge, follows from the
 * corner on the far side, and the tile across that edge reads the same corner: so the pipes always meet.
 */
function shapeOf(bits) {
  const has = (b) => bits.includes(b)
  const west = !has('w'), east = !has('e'), front = !has('s')
  const turnW = has('s') && has('w') && !has('sw'), turnE = has('s') && has('e') && !has('se')
  const [side, up, down] = west ? ['e', 'ne', 'se'] : ['w', 'nw', 'sw']
  return {
    n: has('n'), front, west, east, solo: west && east, open: west !== east, turnW, turnE,
    wideUp: has('n') && has(side) && has(up), wideDown: has('s') && has(side) && has(down),
    // rails that come down from the tile above and end here: at the north-west, the north-east, or a strip in the middle
    endW: has('n') && has('w') && has('e') && !has('nw') && has('ne'), endE: has('n') && has('w') && has('e') && has('nw') && !has('ne'),
    endMid: has('n') && has('w') && has('e') && !has('nw') && !has('ne'),
  }
}

function draw(bits, { posted = false, joint = false, ...look } = {}) {
  const { n, front, west, east, solo, open, turnW, turnE, wideUp, wideDown, endW, endE, endMid } = shapeOf(bits)
  // a strip that turns along a front: the front rail drops through one post, and the open side has no rail of its own
  const step = open && (turnW || turnE)
  const lamps = !n && (west || east) && !step
  const stop = lamps && front // one tile deep: the lamp stands on the front curb, the rail runs into it
  const o = lamps ? UP : 0
  const img = newImage(o + S + (front ? FH : turnW || turnE ? S : 0))
  const wide = { w: 24, c: 12 }
  const X = (x) => (east ? S - x : x) // a distance from the open side
  floor(img, o)
  if (front) face(img, o, { ...look, posted: (posted || endMid) && !west && !east, west, east })

  if (stop) {
    frontCurb(img, o)
    for (const [on, x] of [[west, 0], [east, S - 1]]) if (on) rect(img, x, o + 16, x + 1, o + S, C.ink)
    if (!solo) {
      pipe(img, o, west ? [[14, 13], [S + 5, 13]] : [[-5, 13], [18, 13]])
      sleeveH(img, o, west ? 22 : 5, 4)
    }
    lamp(img, o, solo ? 16 : X(11), 24, 4)
  } else if (solo) {
    // nothing beside the lamp's foot: the strip starts below it
    if (lamps) { for (let y = 0; y < 8; y++) img[o + y].fill(null); rect(img, 0, o + 8, S, o + 9, C.ink) }
    laneCurb(img, o, lamps ? 9 : 0)
    if (front) frontCurb(img, o, 18)
    if (front) for (const x of [0, S - 1]) rect(img, x, o, x + 1, o + S, C.ink)
    pipe(img, o, [[16, lamps ? 3 : -5], [16, front ? 4 : S + 5]])
    if (front) post(img, o, 6)
    if (joint) smallPost(img, o, 16, 4)
    if (lamps) lamp(img, o, 16, 18)
  } else if (open && front) {
    // the side rail bends into the front one
    const c = wideUp ? 12 : 16
    if (wideUp) sideCurb(img, o, east, wide)
    else laneCurb(img, o, 0, 16, 7)
    frontCurb(img, o)
    for (let y = 0; y < 27; y++) for (let i = 0; i < (wideUp ? c : y < 7 ? 0 : 2); i++) put(img, east ? S - 1 - i : i, o + y, i === 0 ? C.ink : i === 1 ? C.curbLt : olive(i, y))
    rect(img, X(0) - (east ? 1 : 0), o, X(0) + (east ? 0 : 1), o + S, C.ink)
    const bend = arc(c + 10, 3, 10, Math.PI, Math.PI / 2)
    pipe(img, o, [[c, -4], [c, 3], ...bend, [S + 5, 13]].map(([x, y]) => [X(x), y]))
    glint(img, o, west ? c + 2 : S - c - 3, 8, west)
  } else if (open && !step) {
    // a rail down the side of a floor; at its top a lamp, or a small post where it takes over from a strip's
    const c = X(12)
    if (lamps) rect(img, east ? S - 24 : 0, o + 8, east ? S : 24, o + 9, C.ink)
    sideCurb(img, o, east, wide, lamps ? 9 : 0)
    if (n && !wideUp) pipe(img, o, [[16, -5], [16, 6]])
    pipe(img, o, [[c, lamps ? 3 : wideUp ? -4 : 8], [c, S + 5]])
    if (joint || (n && !wideUp)) smallPost(img, o, c, wideUp ? 4 : 2)
    if (lamps) lamp(img, o, c, 18)
  } else if (front) {
    if (endMid) laneCurb(img, o, 0, 10)
    if (endW) sideCurb(img, o, false, wide, 0, 9)
    if (endE) sideCurb(img, o, true, wide, 0, 9)
    frontCurb(img, o)
    pipe(img, o, [[-5, 13], [S + 5, 13]])
    if (endMid) post(img, o, 6)
    else if (posted) { post(img, o, 6); sleeveH(img, o, 26, 5) } else if (!endW && !endE) baluster(img, o)
  }

  // where a rail from above stops: a small post, unless the post of a turn stands there anyway
  for (const [on, x0, x1, c] of [[endW && !turnW, 0, 24, 12], [endE && !turnE, S - 24, S, S - 12], [endMid && !front && !turnW && !turnE, 0, S, 16]]) {
    if (!on) continue
    if ((endW && turnE) || (endE && turnW)) { // the turn's post leaves no room for another: the pipe leans into it
      sideCurb(img, o, c > 16, wide, 0, 7); pipe(img, o, [[c, -5], [c, 1], [c > 16 ? c - 5 : c + 5, 9]])
      continue
    }
    if (!front) {
      if (c === 16) laneCurb(img, o, 0, 20)
      else sideCurb(img, o, c > 16, wide, 0, 20)
      rect(img, x0, o + 20, x1, o + 21, C.ink)
    }
    pipe(img, o, [[c, -5], [c, 6]])
    smallPost(img, o, c, front ? 4 : 1, true)
  }

  // where the front rail turns down: a post, its pipe coming out of the arch and over the cell below
  const turn = (x, drop = 26) => { post(img, o, x); sleeveV(img, o, x + 10, drop, 38) }
  if (step || (turnW && turnE)) {
    if (step && n) { if (wideUp) sideCurb(img, o, east, wide); else laneCurb(img, o) }
    if (turnW) railSpan(img, o, 0, 7)
    if (turnE) railSpan(img, o, 25, S)
    turn(6)
  } else for (const [on, isEast] of [[turnW, false], [turnE, true]]) {
    if (!on) continue
    railSpan(img, o, isEast ? S - 2 : 0, isEast ? S : 2)
    turn(isEast ? S - 22 : 2)
  }
  return { img, above: o }
}

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]

/** The rails and the face block; the floor, and the open north, are walkable. A strip one tile wide is all railing. */
function collision(bits) {
  const { n, front, west, east, solo, open, turnW, turnE, wideUp, endW, endE, endMid } = shapeOf(bits)
  const step = open && (turnW || turnE)
  const out = []
  if (front) out.push(box(0, 16, 32, 32 + FH))
  if (solo) out.push(box(0, 0, 32, 32))
  else if (step) out.push(n && !wideUp ? box(0, 0, 32, 32) : west ? box(6, 8, 32, 32) : box(0, 8, 26, 32))
  else if (open) { const w = front && n && !wideUp ? 22 : 12; out.push(west ? box(0, 0, w, 32) : box(32 - w, 0, 32, 32)) }
  if (endW) out.push(box(0, 0, 12, 12))
  if (endE) out.push(box(20, 0, 32, 12))
  if (endMid) out.push(box(4, 0, 28, 20))
  if (!step && turnW && turnE) out.push(box(0, 16, 32, 32))
  else if (!step && turnW) out.push(box(0, 16, 20, 32))
  else if (!step && turnE) out.push(box(12, 16, 32, 32))
  return out
}

const SLOT = 6 // cells a slot has in the picture: one above, the floor, the face
const same = (a, b) => a.length === b.length && a.every((bit) => b.includes(bit))
const STRAIGHT = ['n', 'e', 'w', 'nw', 'ne']
const WEST = ['n', 'ne', 'e', 'se', 's'], EAST = ['n', 'nw', 'w', 'sw', 's'], LANE = ['n', 's'], FULL = TEMPLATE.find((t) => t.bits.length === 8).bits

function tile(col, row, bits, options, weight) {
  const { img, above } = draw(bits, options)
  options.detail?.(img)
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
    ...TEMPLATE.map((t) => tile(t.x, t.y * SLOT, t.bits, {}, t === straight ? 2 : t.bits === FULL ? 24 : same(t.bits, WEST) || same(t.bits, EAST) || same(t.bits, LANE) ? 3 : undefined)),
    tile(0, row, STRAIGHT, { posted: true }, 1.5),
    tile(1, row, STRAIGHT, { look: 'girder' }, 2.5),
    tile(2, row, STRAIGHT, { look: 'girder', posted: true }, 1.5),
    // the pipe hole: weight 0, so painting never picks it; put it by hand
    tile(3, row, STRAIGHT, { look: 'hole' }, 0),
    tile(4, row, STRAIGHT, { look: 'hole', posted: true }, 0),
    tile(5, row, WEST, { joint: true }, 1),
    tile(6, row, EAST, { joint: true }, 1),
    tile(7, row, STRAIGHT, { look: 'middle' }, 1.2),
    tile(8, row, STRAIGHT, { look: 'bricks', posted: true }, 1.2),
    tile(9, row, STRAIGHT, { look: 'mould' }, 0.8),
    tile(10, row, STRAIGHT, { look: 'mould', posted: true }, 0.6),
    tile(11, row, STRAIGHT, { look: 'brace' }, 0.7),
    // whole bays for the ready-made fronts below: weight 0 too, their parts belong side by side
    ...['worn', 'patched', 'drain'].flatMap((bay, b) => [0, 1, 2].map((part) => tile(b * 3 + part, row + SLOT, STRAIGHT, { bay, part, posted: (b ? part + 1 : part) % 2 === 1 }, 0))),
    // a small post on a strip one tile wide
    tile(9, row + SLOT, LANE, { joint: true }, 0.8),
    // the floor's variations
    ...FLOOR_VARIANTS.map((v, i) => tile(i % COLS, row + 2 * SLOT + Math.floor(i / COLS), FULL, { detail: v.draw }, v.weight)),
  ],
})

// Six tiles of front in an even rhythm (a post every 2, a girder every 3), to stamp along an edge painted with the terrain.
const file = path.join(REPO, 'project/tileset-settings.json')
const settings = JSON.parse(fs.readFileSync(file))
const front = (id, name, cells) => ({ id: `pipewall-${id}`, name, size: { w: cells.length, h: 1 }, cells: Object.fromEntries(cells.map(([x, y], i) => [`${i},0`, { tilesetId: 'pipewall.png', x, y }])) })
const bay = (b) => [0, 1, 2].map((part) => [b * 3 + part, row + SLOT])
settings.patterns = [
  ...(settings.patterns ?? []).filter((p) => !p.id.startsWith('pipewall-')),
  front('front', 'Pipe wall front, 6 wide', [...bay(0), ...bay(1)]),
  front('front-hole', 'Pipe wall front, pipe hole', [...bay(0), ...bay(2)]),
]
fs.writeFileSync(file, JSON.stringify(settings, null, 2) + '\n')
