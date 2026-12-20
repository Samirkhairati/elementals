#!/usr/bin/env node
// Builds the Cliff Valley demo (docs/tilesets.md): cliffs painted with a terrain brush, the Godot way.
//
//   * the tileset project/tilesets/Outside/cliffs.png, drawn here, and its metadata cliffs.json:
//       - the terrain set "Cliffs" (Match corners: Low ground, the background, and High ground), 16 tiles;
//       - every tile where high ground meets low ground below it is a tall tile (1 x 2 cells): its top is the edge of the
//         plateau, its bottom the rock face hanging below. Its texture origin (y + 32) moves it down a cell, so it is painted
//         on the edge cell and covers the one below; z 1 draws it over the tiles after it; its collision is the face;
//       - stairs, a tall tile too, with no collision: the way up;
//   * the Cliff Valley level (demo-cliffs): low ground on one TileMapLayer, the plateau painted on a second one by the same
//     solver the editor's terrain brush uses (shared/autotile.ts), stairs, signs; a pad in the Pokécentre at (7, 8).
//
//   node scripts/demos/cliffs.mjs          writes them (the picture and its metadata only when missing)
//   node scripts/demos/cliffs.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/. Then `node scripts/export-maps.mjs --write --only demo-cliffs --force` (and
// `--only pokecentre --force`) and `npm run assets:sync` copy them to the game (`?map=demo-cliffs`).

import path from 'node:path'
import zlib from 'node:zlib'
import { encodePng } from '../../shared/pngEncode.ts'
import { CORNER_BITS, cleanAutotileSets, paintAutotile } from '../../shared/autotile.ts'
import { cleanTilesetMeta } from '../../shared/tileset.ts'
import { PROJECT, T, demoKit, json, levelOutput, outline, padArea, pokecentreOutput, rect, withPokecentrePad, writeOutputs } from './kit.mjs'

const MAP_ID = 'demo-cliffs'
const TILESET = 'cliffs.png'
const TILESET_DIR = path.join(PROJECT, 'tilesets', 'Outside')
const PAD = { x: 7, y: 8 }
const ARRIVAL = { x: 15, y: 17 }
const S = 32
const COLS = 8
const ROWS = 6
const kit = demoKit('cliffs-demo')
const { idOf, state, entity, sign, tileLayer, collisionLayer } = kit

// ── the picture ─────────────────────────────────────────────────────────────────────────────────

const pixels = new Uint8Array(COLS * S * ROWS * S * 4)
const hex = (h, a = 255) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a]
function hash(x, y, salt = 0) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const put = (px, py, c) => c && pixels.set(c, (py * COLS * S + px) * 4)
const low = (x, y) => hex(hash(x, y, 1) < 0.12 ? '#4a8f3f' : hash(x, y, 2) < 0.2 ? '#5fa650' : '#559b47')
const high = (x, y) => hex(hash(x, y, 3) < 0.1 ? '#8fcf6a' : hash(x, y, 4) < 0.2 ? '#7cc35c' : '#86c963')
const rock = (x, y, depth) => {
  const band = Math.floor((y + (hash(x >> 2, 0, 5) * 4)) / 6)
  const v = hash(x, band, 6)
  if (depth < 2) return hex('#5a7a3a') // the grass lip
  if (depth > 25) return hex('#3d2f25') // its foot
  return hex(v < 0.15 ? '#6e5a48' : x % 9 === 0 ? '#5a4838' : v < 0.5 ? '#8c735c' : '#9a8068')
}
const FACE = 28

/**
 * The corner tile `m` (nw 1, ne 2, se 4, sw 8 = high ground) at atlas cell `tx, ty`: the top cell blends the corners; a
 * column whose top is high and bottom low gets a rock face of FACE px below the edge, running on into the cell below.
 * Returns the face's extent per half (for its collision), or null when it has none.
 */
function cornerTile(tx, ty, m) {
  const [nw, ne, se, sw] = [m & 1, m & 2, m & 4, m & 8].map((b) => (b ? 1 : 0))
  const f = (u, v) => nw * (1 - u) * (1 - v) + ne * u * (1 - v) + se * u * v + sw * (1 - u) * v
  const halves = [null, null]
  for (let x = 0; x < S; x++) {
    const u = (x + 0.5) / S
    // the edge: the first pixel going down where the high ground ends (only when the column starts high)
    let edge = -1
    for (let y = 0; y < S; y++) {
      const isHigh = f(u, (y + 0.5) / S) > 0.5
      if (y === 0 && !isHigh) break
      if (!isHigh) {
        edge = y
        break
      }
    }
    for (let y = 0; y < S; y++) put(tx * S + x, ty * S + y, f(u, (y + 0.5) / S) > 0.5 ? high(x, y) : low(x, y))
    if (edge < 0) continue
    for (let d = 0; d < FACE; d++) put(tx * S + x, ty * S + edge + d, rock(x, edge + d, d))
    const h = x < 16 ? 0 : 1
    const top = halves[h]?.top ?? edge
    halves[h] = { top: Math.min(top, edge), bottom: Math.max(halves[h]?.bottom ?? 0, edge + FACE) }
  }
  return halves[0] || halves[1] ? halves : null
}

// the 16 corner tiles, each in a slot of 1 x 2 cells: masks 0-7 on rows 0-1, 8-15 on rows 2-3
const slot = (m) => ({ x: m % 8, y: 2 * Math.floor(m / 8) })
const faces = []
for (let m = 0; m < 16; m++) faces[m] = cornerTile(slot(m).x, slot(m).y, m)

// stairs on rows 4-5, column 0: high ground on top, steps down into the low ground
for (let x = 0; x < S; x++) {
  for (let y = 0; y < S; y++) put(x, 4 * S + y, y < 16 ? high(x, y) : low(x, y))
  for (let d = 0; d < FACE; d++) {
    const y = 16 + d
    const inside = x >= 5 && x < 27
    if (!inside) put(x, 4 * S + y, rock(x, y, d))
    else put(x, 4 * S + y, hex(d % 6 === 5 ? '#6e5a48' : d % 6 === 0 ? '#c9b49a' : '#b09878'))
  }
}
// low ground with flowers (column 1, row 4): for the low ground layer, mixed with the plain one (mask 0)
for (let x = 0; x < S; x++) for (let y = 0; y < S; y++) put(S + x, 4 * S + y, low(x, y))
for (const [x, y, c] of [[8, 9, '#f7f7f2'], [9, 9, '#f2c94c'], [22, 20, '#f7f7f2'], [23, 20, '#f2c94c'], [14, 26, '#e0475b']]) put(S + x, 4 * S + y, hex(c))

const png = Buffer.from(encodePng(COLS * S, ROWS * S, pixels, (d) => zlib.deflateSync(d, { level: 9 })))

// ── the terrain set and the tiles' data ─────────────────────────────────────────────────────────

const bitsOf = (m) => Object.fromEntries(CORNER_BITS.map((b) => [b, m & { nw: 1, ne: 2, se: 4, sw: 8 }[b] ? 'high' : 'low']))
const SETS = cleanAutotileSets([
  {
    id: 'cliffs',
    name: 'Cliffs',
    mode: 'corners',
    terrains: [
      { id: 'low', name: 'Low ground', color: '#4caf50' },
      { id: 'high', name: 'High ground', color: '#a3e635' },
    ],
    tiles: Array.from({ length: 16 }, (_, m) => ({ ...slot(m), bits: bitsOf(m) })),
  },
])
const [CLIFFS] = SETS

const tiles = {}
for (let m = 0; m < 16; m++) {
  const halves = faces[m]
  if (!halves) continue
  // drawn one cell lower than a 1 x 2 tile would be: painted on the edge cell, it covers the cell below
  const polygons = halves.flatMap((h, i) => (h ? [[{ x: i * 16, y: h.top }, { x: i * 16 + 16, y: h.top }, { x: i * 16 + 16, y: h.bottom }, { x: i * 16, y: h.bottom }]] : []))
  tiles[`${slot(m).x},${slot(m).y}`] = { size: { w: 1, h: 2 }, origin: { x: 0, y: S }, z: 1, collision: { polygons } }
}
tiles['0,4'] = { size: { w: 1, h: 2 }, origin: { x: 0, y: S }, z: 1 }
tiles['1,4'] = { probability: 0.2 }
const META = cleanTilesetMeta({ tiles })

// ── the level ───────────────────────────────────────────────────────────────────────────────────

const W = 30
const H = 20
const onMap = ([c, r]) => c >= 0 && r >= 0 && c < W && r < H
const random = (() => {
  let a = 20261221
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
})()
const tile = (x, y) => ({ tilesetId: TILESET, x, y })

// the plateau: three shelves of different depth, a lower terrace in front of the middle one
const cells = new Map()
function paint(list, terrain) {
  const writes = paintAutotile({ set: CLIFFS, tilesetId: TILESET, read: (x, y) => cells.get(`${x},${y}`), cells: list.filter(onMap).map(([x, y]) => ({ x, y })), terrain, random })
  for (const w of writes) {
    if (!onMap([w.x, w.y])) continue
    if (w.tile) cells.set(`${w.x},${w.y}`, w.tile)
    else cells.delete(`${w.x},${w.y}`)
  }
}
paint([...rect(1, 1, 9, 7), ...rect(10, 1, 19, 5), ...rect(20, 1, 28, 8)], 'high')
paint(rect(13, 6, 17, 10), 'high')
// stairs: on an edge cell, they replace its cliff
const STAIRS = [[5, 8], [24, 9], [15, 11]]
for (const [c, r] of STAIRS) cells.set(`${c},${r}`, tile(0, 4))
const cliffs = [...cells].map(([k, t]) => [...k.split(',').map(Number), t])

const lowGround = rect(0, 0, W - 1, H - 1).map(([c, r]) => [c, r, random() < 0.15 ? tile(1, 4) : tile(0, 0)])

function stations() {
  return [
    sign('welcome', 14, 17, 'Cliff Valley', [
      'The cliffs are painted with one terrain brush: the terrain set "Cliffs" of the tileset cliffs (Match corners: Low ground and High ground), Database › Tilesets › cliffs › Terrains.',
      'Pick High ground in the TileMap panel\'s Terrains tab and paint on the "cliffs" layer: the plateau grows, and its edges and rock faces follow.',
    ]),
    sign('tall', 11, 14, 'Tall tiles', [
      'Every tile where high ground meets low ground below it is a tall tile: 1 x 2 cells (Setup › Merge into one tile). Its top half is the edge, its bottom half the rock face.',
      'Its texture origin is y + 32 (Select › Rendering): it is painted on the edge cell and hangs into the cell below. Z index 1 draws it over the tiles painted after it.',
      'Its collision is a polygon on the face (Select › Physics): you cannot walk through the rock, only up the stairs.',
    ]),
    sign('layers', 4, 11, 'Two layers', [
      'The low ground is one TileMapLayer, the cliffs another one above it: where the cliffs layer has no tile, the low ground shows.',
    ]),
    sign('stairs', 17, 13, 'Stairs', [
      'The stairs are a tall tile too, painted over an edge cell by hand (Tiles tab), with no collision: the way up.',
    ]),
    entity('way-out', 'Way out', 15, 19, {
      Area: padArea(),
      Event: { states: [state('way-out', 'Leave', [['onEnter', { who: 'player' }, ['warp', { map: 'pokecentre', x: PAD.x, y: PAD.y - 1, facing: 'up', fade: true }]]])] },
    }),
  ]
}

function valleyMap() {
  const border = outline(0, 0, W - 1, H - 1).filter(([c, r]) => !(c === 15 && r === H - 1))
  return {
    name: 'Cliff Valley',
    width: W,
    height: H,
    schemaVersion: 12,
    nodes: [
      {
        id: idOf('ground'),
        type: 'group',
        name: 'Ground',
        children: [
          tileLayer('low', 'low ground', lowGround, W),
          tileLayer('cliffs', 'cliffs', cliffs, W),
          tileLayer('stones', 'stones', border.map(([c, r]) => [c, r, T.stone]), W),
        ],
      },
      { id: idOf('stations'), type: 'group', name: 'Stations', children: stations() },
      collisionLayer('collision', border, W),
    ],
  }
}

writeOutputs([
  [path.join(TILESET_DIR, TILESET), png, { once: true }],
  [path.join(TILESET_DIR, 'cliffs.json'), json({ name: 'cliffs', autotiles: SETS, ...META }), { once: true }],
  levelOutput(MAP_ID, valleyMap()),
  pokecentreOutput((map) => withPokecentrePad(map, kit, { name: 'To Cliff Valley', col: PAD.x, row: PAD.y, warp: { map: MAP_ID, x: ARRIVAL.x, y: ARRIVAL.y } })),
])
