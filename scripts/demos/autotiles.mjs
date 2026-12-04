#!/usr/bin/env node
// Builds the autotiles demo (docs/autotiles.md):
//
//   * the tileset project/tilesets/Outside/meadow.png, drawn here, with its labelled autotile sets in meadow.json:
//       Meadow      (Corners: Grass, the background, Path and Water; 16 tiles for each pair, plus grass / path / water variants)
//       Trail       (Sides: a narrow dirt trail drawn over the ground, 16 tiles)
//       Tall grass  (Corners and sides: the 47-tile set, drawn over the ground)
//     and four loose decorations (flowers, a rock, a mushroom) for the scatter brush;
//   * the Autotile Meadow level (demo-autotiles), painted by the same solver the editor's terrain brush uses
//     (shared/autotile.ts): a meadow with a path and a pond, trails (two side by side, kept apart by Path painting), tall grass
//     patches and scattered flowers, with a sign at each;
//   * a pad in the Pokécentre at (11, 8) that leads there.
//
//   node scripts/demos/autotiles.mjs          writes them (the picture and its metadata only when missing)
//   node scripts/demos/autotiles.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/. Then `node scripts/export-maps.mjs --write --only demo-autotiles --force` (and
// `--only pokecentre --force`) and `npm run assets:sync` copy them to the game (`?map=demo-autotiles`).

import path from 'node:path'
import zlib from 'node:zlib'
import { encodePng } from '../../shared/pngEncode.ts'
import { ALL_BITS, CORNER_BITS, SIDE_BITS, cleanAutotileSets, paintAutotile } from '../../shared/autotile.ts'
import { PROJECT, T, demoKit, json, levelOutput, outline, padArea, pokecentreOutput, rect, withPokecentrePad, writeOutputs } from './kit.mjs'

const MAP_ID = 'demo-autotiles'
const TILESET = 'meadow.png'
const TILESET_DIR = path.join(PROJECT, 'tilesets', 'Outside')
const PAD = { x: 11, y: 8 }
const ARRIVAL = { x: 15, y: 16 }
const S = 32
const COLS = 8
const ROWS = 13
const kit = demoKit('autotiles-demo')
const { idOf, state, entity, sign, tileLayer, collisionLayer } = kit

// ── drawing ─────────────────────────────────────────────────────────────────────────────────────

const pixels = new Uint8Array(COLS * S * ROWS * S * 4)
const hex = (h, a = 255) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a]
const CLEAR = [0, 0, 0, 0]
function put(tx, ty, x, y, rgba) {
  pixels.set(rgba, ((ty * S + y) * COLS * S + tx * S + x) * 4)
}
/** A stable pseudo-random number in [0, 1) for a pixel (and a salt). */
function hash(x, y, salt = 0) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** Smooth noise in [-0.5, 0.5] on an 8-pixel lattice of the tile. */
function smooth(x, y, salt) {
  const gx = x / 8
  const gy = y / 8
  const x0 = Math.floor(gx)
  const y0 = Math.floor(gy)
  const fx = gx - x0
  const fy = gy - y0
  const at = (a, b) => hash(a, b, salt)
  const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx
  const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx
  return top * (1 - fy) + bottom * fy - 0.5
}

const PALETTE = {
  grass: ['#5fae4e', '#55a145', '#6cbc5a', '#4a9440'],
  path: ['#d6b47a', '#c7a266', '#e2c48e', '#ad8c58'],
  water: ['#3f86c8', '#3779b8', '#6aa8e0', '#9cc9ee'],
}
function grass(x, y) {
  const v = hash(x, y, 1)
  return hex(v < 0.08 ? PALETTE.grass[3] : v < 0.2 ? PALETTE.grass[1] : v < 0.3 ? PALETTE.grass[2] : PALETTE.grass[0])
}
function dirt(x, y) {
  const v = hash(x, y, 2)
  return hex(v < 0.03 ? PALETTE.path[3] : v < 0.15 ? PALETTE.path[1] : v < 0.27 ? PALETTE.path[2] : PALETTE.path[0])
}
function water(x, y) {
  // ripples repeat every 16 pixels, so they run on across tiles
  if ((x + 2 * y) % 16 < 2 && hash(x >> 2, y >> 2, 5) < 0.5) return hex(PALETTE.water[2])
  return hex(hash(x, y, 3) < 0.15 ? PALETTE.water[1] : PALETTE.water[0])
}

/**
 * A corners tile: the four corners (nw, ne, se, sw) are 1 for the terrain, 0 for grass. The terrain's share at each pixel
 * is the corners blended across the tile, so neighbouring tiles meet half-way along every edge.
 */
function cornerTile(tx, ty, corners, inner, kind) {
  const [nw, ne, se, sw] = corners
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S
      const v = (y + 0.5) / S
      const f = nw * (1 - u) * (1 - v) + ne * u * (1 - v) + se * u * v + sw * (1 - u) * v
      const g = f + smooth(x, y, 7) * 0.35 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v)
      let c
      if (kind === 'water') c = g > 0.56 ? inner(x, y) : g > 0.5 ? hex(PALETTE.water[3]) : g > 0.42 ? hex('#e2d39a') : grass(x, y)
      else c = g > 0.5 ? inner(x, y) : g > 0.44 ? hex('#3f7d36') : grass(x, y)
      put(tx, ty, x, y, c)
    }
  }
}

/** A tile drawn on a clear background: `inside(x, y)` filled with `fill`, outlined in `edge` where it meets the outside. */
function overlayTile(tx, ty, inside, fill, edge) {
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (inside(x, y)) put(tx, ty, x, y, fill(x, y))
      else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => x + dx >= 0 && x + dx < S && y + dy >= 0 && y + dy < S && inside(x + dx, y + dy))) put(tx, ty, x, y, hex(edge))
      else put(tx, ty, x, y, CLEAR)
    }
  }
}

/** A trail tile: a 10-pixel dirt track from the middle to each joined side (n, e, s, w). */
function trailTile(tx, ty, sides) {
  const [n, e, s, w] = sides
  const inside = (x, y) => {
    const band = (a) => a >= 11 && a < 21
    if ((x + 0.5 - 16) ** 2 + (y + 0.5 - 16) ** 2 <= 5.5 ** 2) return true
    return (n && band(x) && y < 16) || (s && band(x) && y >= 16) || (e && band(y) && x >= 16) || (w && band(y) && x < 16)
  }
  const fill = (x, y) => {
    const v = hash(x, y, 11)
    return hex(v < 0.12 ? '#a57845' : v < 0.24 ? '#c99b63' : '#b98a52')
  }
  overlayTile(tx, ty, inside, fill, '#7a5c34')
}

/** A tall grass tile of the 47-tile set: `bits` says which sides and corners join. */
function tallGrassTile(tx, ty, bits) {
  const m = 5
  const r = 6
  const inside = (x, y) => {
    const px = x + 0.5
    const py = y + 0.5
    if (!bits.n && y < m) return false
    if (!bits.s && y >= S - m) return false
    if (!bits.w && x < m) return false
    if (!bits.e && x >= S - m) return false
    // round the outer corners where both sides are open
    const round = (cx, cy) => (px - cx) ** 2 + (py - cy) ** 2 > r * r
    if (!bits.n && !bits.w && px < m + r && py < m + r && round(m + r, m + r)) return false
    if (!bits.n && !bits.e && px > S - m - r && py < m + r && round(S - m - r, m + r)) return false
    if (!bits.s && !bits.w && px < m + r && py > S - m - r && round(m + r, S - m - r)) return false
    if (!bits.s && !bits.e && px > S - m - r && py > S - m - r && round(S - m - r, S - m - r)) return false
    // notch the inner corners: both sides join but the corner does not
    if (bits.n && bits.w && !bits.nw && x < m && y < m) return false
    if (bits.n && bits.e && !bits.ne && x >= S - m && y < m) return false
    if (bits.s && bits.w && !bits.sw && x < m && y >= S - m) return false
    if (bits.s && bits.e && !bits.se && x >= S - m && y >= S - m) return false
    return true
  }
  const fill = (x, y) => {
    const shift = Math.floor(hash(x, 0, 13) * 8)
    if (x % 4 === 1 && (y + shift) % 8 < 3) return hex((y + shift) % 8 === 0 ? '#7cc766' : '#4c9e48')
    return hex(hash(x, y, 14) < 0.1 ? '#296b2e' : '#2f7a34')
  }
  overlayTile(tx, ty, inside, fill, '#1f4d24')
}

/** Little extras on a finished tile: `dots` are [x, y, colour]. */
function dots(tx, ty, list) {
  for (const [x, y, c] of list) put(tx, ty, x, y, hex(c))
}
const flowerAt = (cx, cy, petal, heart) => [[cx, cy - 1, petal], [cx - 1, cy, petal], [cx + 1, cy, petal], [cx, cy + 1, petal], [cx, cy, heart]]
function scatterTile(tx, ty, what) {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) put(tx, ty, x, y, CLEAR)
  if (what === 'red') dots(tx, ty, [[10, 17, '#3d7a35'], [10, 18, '#3d7a35'], [21, 13, '#3d7a35'], [21, 14, '#3d7a35'], ...flowerAt(10, 15, '#e0475b', '#f7d154'), ...flowerAt(21, 11, '#e0475b', '#f7d154'), ...flowerAt(15, 22, '#f06d80', '#f7d154')])
  if (what === 'yellow') dots(tx, ty, [...flowerAt(9, 10, '#f7d154', '#c2701d'), ...flowerAt(16, 14, '#f9e27d', '#c2701d'), ...flowerAt(23, 9, '#f7d154', '#c2701d'), ...flowerAt(12, 22, '#f9e27d', '#c2701d'), ...flowerAt(22, 21, '#f7d154', '#c2701d')])
  if (what === 'rock') {
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = ((x + 0.5 - 16) / 9) ** 2 + ((y + 0.5 - 19) / 6) ** 2
        if (d <= 1) put(tx, ty, x, y, hex(d > 0.75 ? '#5b6068' : y < 17 && x < 16 ? '#b0b5bd' : hash(x, y, 21) < 0.2 ? '#7b8088' : '#8a8f98'))
      }
  }
  if (what === 'mushroom') {
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const cap = ((x + 0.5 - 16) / 7) ** 2 + ((y + 0.5 - 16) / 5) ** 2 <= 1 && y < 17
        const stem = x >= 14 && x < 18 && y >= 17 && y < 23
        if (cap) put(tx, ty, x, y, hex(hash(x, y, 22) < 0.12 && y < 15 ? '#fbeff0' : '#d63c3c'))
        else if (stem) put(tx, ty, x, y, hex(x === 14 ? '#cfc6b0' : '#efe7d2'))
      }
  }
}

// Meadow (corners): grass / path on rows 0-1, grass / water on rows 2-3; corner mask m: nw 1, ne 2, se 4, sw 8.
const cornersOf = (m) => [m & 1 ? 1 : 0, m & 2 ? 1 : 0, m & 4 ? 1 : 0, m & 8 ? 1 : 0]
for (let m = 0; m < 16; m++) cornerTile(m % 8, Math.floor(m / 8), cornersOf(m), dirt, 'path')
for (let m = 0; m < 16; m++) cornerTile(m % 8, 2 + Math.floor(m / 8), cornersOf(m), water, 'water')
// the grass / water block's all-grass slot is a grass variant with tufts; row 4 has more variants and the decorations
const tufts = []
for (const [x, y] of [[6, 8], [7, 7], [8, 8], [22, 20], [23, 19], [24, 20], [14, 26], [15, 25], [16, 26]]) tufts.push([x, y, '#3a8232'])
dots(0, 2, tufts)
cornerTile(0, 4, [0, 0, 0, 0], dirt, 'path')
dots(0, 4, [...flowerAt(7, 9, '#f4f1e8', '#f7d154'), ...flowerAt(22, 6, '#f4f1e8', '#f7d154'), ...flowerAt(13, 22, '#f4f1e8', '#f7d154'), ...flowerAt(25, 24, '#f9e27d', '#c2701d')])
cornerTile(1, 4, [0, 0, 0, 0], dirt, 'path')
dots(1, 4, [[8, 10, '#3a8232'], [9, 10, '#3a8232'], [8, 11, '#3a8232'], [20, 18, '#3a8232'], [21, 18, '#3a8232'], [21, 19, '#3a8232'], [12, 25, '#3a8232'], [13, 24, '#3a8232']])
cornerTile(2, 4, [1, 1, 1, 1], dirt, 'path')
dots(2, 4, [[8, 9, '#9a8058'], [9, 9, '#8a7048'], [20, 21, '#9a8058'], [21, 21, '#8a7048'], [14, 15, '#9a8058'], [25, 8, '#8a7048']])
cornerTile(3, 4, [1, 1, 1, 1], water, 'water')
dots(3, 4, [[9, 9, '#e6f3fd'], [10, 9, '#cde6fa'], [21, 18, '#e6f3fd'], [22, 18, '#cde6fa'], [15, 25, '#e6f3fd']])
scatterTile(4, 4, 'red')
scatterTile(5, 4, 'yellow')
scatterTile(6, 4, 'rock')
scatterTile(7, 4, 'mushroom')
// Trail (sides): rows 5-6, side mask m: n 1, e 2, s 4, w 8
const sidesOf = (m) => [m & 1, m & 2, m & 4, m & 8].map(Boolean)
for (let m = 0; m < 16; m++) trailTile(m % 8, 5 + Math.floor(m / 8), sidesOf(m))
// Tall grass (corners and sides): rows 7-12, the 47 masks in order (a corner only where both its sides join)
const BLOB = []
for (let m = 0; m < 256; m++) {
  const bits = Object.fromEntries(ALL_BITS.map((b, i) => [b, !!(m & (1 << i))]))
  if (['ne', 'se', 'sw', 'nw'].every((c) => !bits[c] || (bits[c[0]] && bits[c[1]]))) BLOB.push(bits)
}
BLOB.forEach((bits, i) => tallGrassTile(i % 8, 7 + Math.floor(i / 8), bits))

const png = Buffer.from(encodePng(COLS * S, ROWS * S, pixels, (d) => zlib.deflateSync(d, { level: 9 })))

// ── the labels ──────────────────────────────────────────────────────────────────────────────────

const label = (corners, ids) => Object.fromEntries(CORNER_BITS.map((b) => [b, corners[{ nw: 0, ne: 1, se: 2, sw: 3 }[b]] ? ids[1] : ids[0]]))
const meadowTiles = []
for (let m = 0; m < 16; m++) meadowTiles.push({ x: m % 8, y: Math.floor(m / 8), bits: label(cornersOf(m), ['grass', 'path']) })
for (let m = 1; m < 16; m++) meadowTiles.push({ x: m % 8, y: 2 + Math.floor(m / 8), bits: label(cornersOf(m), ['grass', 'water']) })
const all = (id) => label([0, 0, 0, 0], [id, id])
meadowTiles.push({ x: 0, y: 2, bits: all('grass'), weight: 0.4 }, { x: 0, y: 4, bits: all('grass'), weight: 0.25 }, { x: 1, y: 4, bits: all('grass'), weight: 0.25 })
meadowTiles.push({ x: 2, y: 4, bits: all('path'), weight: 0.5 }, { x: 3, y: 4, bits: all('water'), weight: 0.5 })

const trailTiles = []
for (let m = 0; m < 16; m++) trailTiles.push({ x: m % 8, y: 5 + Math.floor(m / 8), center: 'trail', bits: Object.fromEntries(SIDE_BITS.filter((_, i) => m & (1 << i)).map((b) => [b, 'trail'])) })

const tallTiles = BLOB.map((bits, i) => ({ x: i % 8, y: 7 + Math.floor(i / 8), center: 'tall', bits: Object.fromEntries(ALL_BITS.filter((b) => bits[b]).map((b) => [b, 'tall'])) }))

const SETS = cleanAutotileSets([
  {
    id: 'meadow',
    name: 'Meadow',
    mode: 'corners',
    terrains: [
      { id: 'grass', name: 'Grass', color: '#4caf50' },
      { id: 'path', name: 'Path', color: '#c8a165' },
      { id: 'water', name: 'Water', color: '#3b82f6' },
    ],
    tiles: meadowTiles,
  },
  { id: 'trail', name: 'Trail', mode: 'sides', terrains: [{ id: 'trail', name: 'Trail', color: '#a16207' }], tiles: trailTiles },
  { id: 'tall-grass', name: 'Tall grass', mode: 'blob', terrains: [{ id: 'tall', name: 'Tall grass', color: '#15803d' }], tiles: tallTiles },
])
const [MEADOW, TRAIL, TALL] = SETS

// ── the level, painted by the solver ────────────────────────────────────────────────────────────

const W = 30
const H = 20
/** mulberry32: the same map every run. */
function seeded(seed) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const random = seeded(20261205)
const onMap = ([c, r]) => c >= 0 && r >= 0 && c < W && r < H

/** A layer painted through the solver, the way the editor's brush does it. */
function painter(set) {
  const cells = new Map()
  return {
    cells,
    paint(list, terrain, extra = {}) {
      const writes = paintAutotile({ set, tilesetId: TILESET, read: (x, y) => cells.get(`${x},${y}`), cells: list.filter(onMap).map(([x, y]) => ({ x, y })), terrain, random, ...extra })
      for (const w of writes) {
        if (!onMap([w.x, w.y])) continue
        if (w.tile) cells.set(`${w.x},${w.y}`, w.tile)
        else cells.delete(`${w.x},${w.y}`)
      }
    },
    /** A stroke of Path painting: each step joins the one before, like a drag of the brush. */
    path(list, terrain) {
      list.forEach((cell, i) => this.paint([cell], terrain, { path: true, prev: i > 0 ? { x: list[i - 1][0], y: list[i - 1][1] } : null }))
    },
    list: () => [...cells].map(([k, t]) => [...k.split(',').map(Number), t]),
  }
}
const line = (c0, r0, c1, r1) => {
  const out = []
  const n = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0))
  for (let i = 0; i <= n; i++) out.push([c0 + Math.sign(c1 - c0) * i, r0 + Math.sign(r1 - r0) * i])
  return out
}
const round = (c0, r0, c1, r1) => rect(c0, r0, c1, r1).filter(([c, r]) => !((c === c0 || c === c1) && (r === r0 || r === r1)))

// the ground: grass everywhere, a path from the way out, a pond
const ground = painter(MEADOW)
ground.paint(rect(0, 0, W - 1, H - 1), 'grass')
const pond = [...round(20, 3, 26, 7), ...round(22, 2, 25, 3), [27, 5], [27, 6]]
ground.paint(pond, 'water')
const road = [...line(15, 18, 15, 11), ...line(14, 11, 8, 11), ...line(8, 10, 8, 4), ...line(16, 11, 19, 11), [19, 10]]
ground.paint(road, 'path')

// trails on their own layer: two side by side painted as paths (they stay apart), then a crossing one painted with Connect
const trails = painter(TRAIL)
trails.path(line(2, 1, 6, 1).concat(line(6, 2, 6, 3)), 'trail')
trails.path(line(2, 2, 5, 2).concat(line(5, 3, 5, 5)), 'trail')
trails.paint(line(10, 2, 13, 2).concat(line(11, 1, 11, 4)), 'trail')

// tall grass patches
const tall = painter(TALL)
tall.paint(rect(2, 13, 7, 16), 'tall')
tall.paint(rect(4, 12, 5, 12), 'tall')
tall.paint([...rect(22, 12, 26, 13), ...rect(24, 14, 26, 16)], 'tall')

// scattered flowers on plain grass (the scatter brush: random tiles, a share of the cells)
const busy = new Set([...pond, ...road, ...trails.list(), ...tall.list()].map(([c, r]) => `${c},${r}`))
const DECOR = [4, 5, 6, 7].map((x) => ({ tilesetId: TILESET, x, y: 4 }))
const flowers = []
for (const [c, r] of rect(1, 1, W - 2, H - 2)) {
  if (busy.has(`${c},${r}`) || ground.cells.get(`${c},${r}`)?.y !== 0 || ground.cells.get(`${c},${r}`)?.x !== 0) continue
  if (random() < 0.07) flowers.push([c, r, DECOR[Math.floor(random() * DECOR.length)]])
}

function stations() {
  return [
    sign('welcome', 13, 17, 'Autotile Meadow', [
      'Every tile of this meadow was painted with a terrain brush: Grass, Path, Water, Trail and Tall grass. Nothing was picked tile by tile.',
      'In the editor, pick a terrain in the Tileset Preview panel (above the meadow tileset) and paint: the editor chooses each tile from its neighbours.',
      'The terrains are set up once per tileset, in Database › Tilesets › meadow › Autotiles.',
    ]),
    sign('path', 16, 13, 'Path and pond', [
      'The path and the pond are one Corners set, Meadow: each tile says which ground is on its four corners, so grass blends into path and water.',
      'Grass is the set\'s first terrain, its background: painting a path on an empty layer still draws its grass edge.',
      'Several tiles can fit the same corners: the grass with tufts or flowers is picked now and then, by weight.',
    ]),
    sign('trails', 8, 2, 'Trails', [
      'The trails are a Sides set: each tile joins its neighbours by its four sides, so a trail one tile wide works.',
      'The two trails on the left touch but stay apart: they were painted with Path, which joins cells only along the stroke.',
      'The cross on the right was painted with Connect: it joins everything it touches.',
    ]),
    sign('tall', 9, 14, 'Tall grass', [
      'The tall grass is a Corners and sides set: the 47 tiles of a patch with its edges, corners and inner corners.',
      'It is drawn over the meadow on its own layer, so erasing it shows the grass below, and the eraser repairs the edges around what it clears.',
    ]),
    sign('flowers', 3, 9, 'Scatter', [
      'The flowers and rocks were scattered: pick several tiles, Random paint mode, and lower the Density in the toolbar. The brush fills only that share of the cells.',
    ]),
    entity('way-out', 'Way out', 15, 18, {
      Area: padArea(),
      Event: { states: [state('way-out', 'Leave', [['onEnter', { who: 'player' }, ['warp', { map: 'pokecentre', x: 5, y: 8, facing: 'up', fade: true }]]])] },
    }),
  ]
}

function meadowMap() {
  const border = outline(0, 0, W - 1, H - 1).filter(([c, r]) => !(c === 15 && r === H - 1))
  return {
    name: 'Autotile Meadow',
    width: W,
    height: H,
    schemaVersion: 12,
    nodes: [
      {
        id: idOf('ground'),
        type: 'group',
        name: 'Ground',
        children: [
          tileLayer('ground', 'ground', ground.list(), W),
          tileLayer('trails', 'trails', trails.list(), W),
          tileLayer('tall-grass', 'tall grass', tall.list(), W),
          tileLayer('flowers', 'flowers', flowers, W),
          tileLayer('stones', 'stones', border.map(([c, r]) => [c, r, T.stone]), W),
        ],
      },
      { id: idOf('stations'), type: 'group', name: 'Stations', children: stations() },
      collisionLayer('collision', [...border, ...pond], W),
    ],
  }
}

writeOutputs([
  [path.join(TILESET_DIR, TILESET), png, { once: true }],
  [path.join(TILESET_DIR, 'meadow.json'), json({ name: 'meadow', autotiles: SETS }), { once: true }],
  levelOutput(MAP_ID, meadowMap()),
  pokecentreOutput((map) => withPokecentrePad(map, kit, { name: 'To the Autotile Meadow', col: PAD.x, row: PAD.y, warp: { map: MAP_ID, x: ARRIVAL.x, y: ARRIVAL.y } })),
])
