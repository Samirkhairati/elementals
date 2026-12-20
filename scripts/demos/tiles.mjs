#!/usr/bin/env node
// Builds the Tile Garden demo (docs/tilesets.md): everything a Godot-style TileSet gives a tile, on one map.
//
//   * the tileset project/tilesets/Outside/garden16.png, drawn here: 16 px art with a 1 px margin and separation (its atlas,
//     Database › Tilesets › Setup), drawn at the 32 px cell; its metadata garden16.json gives the tiles
//       - big tiles: two 2 x 2 trees and a 3 x 3 house, painted from their bottom-left cell, y-sorted with the player;
//       - alternatives: a fence corner and an arrow flipped / turned, white flowers tinted red, blue and yellow;
//       - probability: grass with flowers now and then, scattered tufts;
//       - animation: the pond (4 frames), torches (3 frames, each starting on its own frame);
//       - collision: full (water, rocks), polygons (fence rails, stumps, tree trunks, the house walls);
//       - custom data: `ground` (grass, sand, wood, water: the terrain kind On Terrain reads) and `slow` (sand);
//       - a texture origin and a z inside the layer (the bush stands a little higher and draws over its neighbours);
//   * project/tileset-settings.json gets the custom data layer `slow` and the pattern "Flower bed" (stamped three times);
//   * the scene demo/garden-flower (a flower pot that talks), placed four times like scene tiles;
//   * the Tile Garden level (demo-tiles) with a sign at each station, and a pad in the Pokécentre at (4, 8).
//
//   node scripts/demos/tiles.mjs          writes them (the picture and its metadata only when missing)
//   node scripts/demos/tiles.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/. Then `node scripts/export-maps.mjs --write --only demo-tiles --force` (and
// `--only pokecentre --force`) and `npm run assets:sync` copy them to the game (`?map=demo-tiles`).

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { encodePng } from '../../shared/pngEncode.ts'
import { createGraphNode } from '../../shared/engine/graph.ts'
import { cleanTilesetMeta, cleanTilesetSettings } from '../../shared/tileset.ts'
import { entityWithComponents } from '../../shared/sceneEntity.ts'
import { PROJECT, SOLID_BOX, T, demoKit, json, levelOutput, outline, padArea, pokecentreOutput, rect, say, sprite, withPokecentrePad, writeOutputs } from './kit.mjs'

const MAP_ID = 'demo-tiles'
const TILESET = 'garden16.png'
const TILESET_DIR = path.join(PROJECT, 'tilesets', 'Outside')
const SETTINGS_FILE = path.join(PROJECT, 'tileset-settings.json')
const FLOWER_SCENE = 'demo/garden-flower'
const PAD = { x: 4, y: 8 }
const ARRIVAL = { x: 15, y: 18 }
const kit = demoKit('tiles-demo')
const { idOf, state, entity, sign, tileLayer, collisionLayer } = kit

// ── the picture: 8 x 8 tiles of 16 px, a 1 px margin and a 1 px separation ─────────────────────

const TS = 16
const STEP = TS + 1
const N = 8
const IMG = 1 + N * STEP
const pixels = new Uint8Array(IMG * IMG * 4)
const hex = (h, a = 255) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a]
function hash(x, y, salt = 0) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** Draws the atlas rectangle of the `w` x `h` tile at `tx, ty` (separations inside a big tile included): `fn(x, y, W, H)` -> colour or null. */
function draw(tx, ty, fn, w = 1, h = 1) {
  const W = w * TS + (w - 1)
  const H = h * TS + (h - 1)
  const ox = 1 + tx * STEP
  const oy = 1 + ty * STEP
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = fn(x, y, W, H)
      if (c) pixels.set(c, ((oy + y) * IMG + ox + x) * 4)
    }
  }
}
const pick = (v, list) => hex(list[Math.min(list.length - 1, Math.floor(v * list.length))])
const grassAt = (x, y) => pick(hash(x, y, 1), ['#4f9a43', '#5aa84c', '#5aa84c', '#5aa84c', '#64b455', '#5aa84c'])

// row 0: grass, grass with flowers, sand, planks, the pond (4 frames)
draw(0, 0, grassAt)
draw(1, 0, (x, y) => ([[4, 4], [11, 9], [6, 12]].some(([a, b]) => x === a && y === b) ? hex('#f4e04d') : [[4, 3], [3, 4], [5, 4], [4, 5], [11, 8], [10, 9], [12, 9], [11, 10]].some(([a, b]) => x === a && y === b) ? hex('#f7f7f2') : grassAt(x, y)))
draw(2, 0, (x, y) => pick(hash(x, y, 2), ['#c9a96b', '#d8b97a', '#d8b97a', '#e3c88d']))
draw(3, 0, (x, y) => (y % 4 === 3 ? hex('#6b4426') : x === (y < 8 ? 5 : 11) && y % 4 !== 3 ? hex('#7a4f2c') : pick(hash(x, y, 3), ['#9a6638', '#a8723f', '#a8723f'])))
for (let f = 0; f < 4; f++) {
  draw(4 + f, 0, (x, y) => {
    const wave = (x + y * 2 + f * 4) % 16
    return wave < 2 ? hex('#9fd0f2') : wave < 3 ? hex('#6aaee6') : hex(hash(x, y, 4) < 0.1 ? '#3478bd' : '#3c86cc')
  })
}
// row 1: fence rail, fence corner, white flower, torch (3 frames), rock, stump
// Rails on rows 5-6 and 9-10, posts at the ends: the same under a flip, so flipped and turned copies line up.
const RAIL = [5, 6, 9, 10]
const railShade = (a) => hex(a === 5 || a === 9 ? '#a06a3c' : '#6e4526')
draw(0, 1, (x, y) => ((x <= 2 || x >= 13) && y >= 3 && y <= 12 ? hex(x === 0 || x === 13 ? '#5c3b20' : '#8a5a32') : RAIL.includes(y) ? railShade(y) : null))
// a corner: a post in the middle, a rail to the right and one down
draw(1, 1, (x, y) => {
  if (x >= 4 && x <= 11 && y >= 3 && y <= 12) return hex(x === 4 ? '#5c3b20' : '#8a5a32')
  if (RAIL.includes(y) && x >= 12) return railShade(y)
  if (RAIL.includes(x) && y >= 13) return railShade(x)
  return null
})
draw(2, 1, (x, y) => {
  if (x === 8 && y >= 8) return hex('#3d7a35')
  if (y === 11 && (x === 9 || x === 10)) return hex('#3d7a35')
  const d = (x - 8) ** 2 + (y - 6) ** 2
  if (d <= 2) return hex('#f2c94c')
  if (d <= 13) return hex(hash(x, y, 5) < 0.2 ? '#d9d9d9' : '#ffffff')
  return null
})
for (let f = 0; f < 3; f++) {
  draw(3 + f, 1, (x, y) => {
    if (x >= 7 && x < 9 && y >= 8) return hex(x === 7 ? '#5c3b20' : '#7a4f2c')
    const top = [2, 1, 3][f]
    const lean = [0, 1, -1][f]
    const fx = x - 8 - lean * (8 - y) * 0.2
    if (y >= top && y < 9 && Math.abs(fx) <= (y - top) * 0.45 + 0.5) return hex(Math.abs(fx) < (y - top) * 0.2 ? '#fff3a0' : y > 6 ? '#f08a24' : '#f7c236')
    return null
  })
}
draw(6, 1, (x, y) => {
  const d = ((x - 7.5) / 6.5) ** 2 + ((y - 9.5) / 5) ** 2
  return d <= 1 ? hex(d > 0.7 ? '#5b6068' : x < 7 && y < 9 ? '#b0b5bd' : '#8a8f98') : null
})
draw(7, 1, (x, y) => {
  const d = Math.hypot(x - 7.5, y - 8.5)
  return d <= 6 ? hex(d > 5 ? '#5c3b20' : Math.floor(d) % 2 ? '#b98a52' : '#d4a86a') : null
})
// rows 2-3: two 2 x 2 trees; rows 2-4: a 3 x 3 house
draw(0, 2, (x, y, W, H) => {
  if (x >= 13 && x < 20 && y >= 22) return hex(x < 15 ? '#5c3b20' : '#7a4f2c')
  const d = ((x - 16) / 15) ** 2 + ((y - 12) / 12) ** 2
  if (d <= 1) return hex(d > 0.8 ? '#2f6b2a' : hash(x >> 1, y >> 1, 6) < 0.25 ? '#4f9a43' : x + y < 22 ? '#6cbc5a' : '#3e8236')
  if (y >= H - 3 && Math.abs(x - 16) < 10) return hex('#000000', 60)
  return null
}, 2, 2)
draw(2, 2, (x, y, W, H) => {
  if (x >= 14 && x < 19 && y >= 26) return hex('#5c3b20')
  const tier = Math.floor(y / 9)
  const half = (y % 9) * 1.4 + 3 + tier * 1.5
  if (y < 27 && Math.abs(x - 16) <= half) return hex(Math.abs(x - 16) > half - 1.5 ? '#1f4d24' : x < 16 ? '#3e8a43' : '#2f6b33')
  if (y >= H - 3 && Math.abs(x - 16) < 9) return hex('#000000', 60)
  return null
}, 2, 2)
draw(4, 2, (x, y, W, H) => {
  const roof = 22
  if (y < roof) {
    const half = 6 + y * 1.1
    if (Math.abs(x - W / 2) > half) return null
    return hex(y % 4 === 3 ? '#8c2f2a' : (x + (y >> 2)) % 6 === 0 ? '#a8423a' : '#c4524a')
  }
  if (x < 3 || x >= W - 3) return null
  if (x >= 21 && x < 29 && y >= H - 14) return hex(x === 21 || x === 28 || y === H - 14 ? '#4a2e18' : x === 26 && y === H - 7 ? '#f2c94c' : '#7a4f2c')
  if ((x >= 7 && x < 15 || x >= 35 && x < 43) && y >= roof + 5 && y < roof + 13) return hex(x === 7 || x === 14 || x === 35 || x === 42 || y === roof + 5 || y === roof + 12 ? '#4a2e18' : x === 11 || x === 39 || y === roof + 9 ? '#4a2e18' : '#9fd0f2')
  return hex(y === roof ? '#6b4426' : (y - roof) % 5 === 4 ? '#d9c39a' : '#ead6ad')
}, 3, 3)
// row 4: a tuft, pebbles, a mushroom, a bush (raised by its texture origin)
draw(0, 4, (x, y) => ([3, 6, 8, 11, 13].some((c) => Math.abs(x - c) <= (y > 10 ? 1 : 0) && y > 6 + (c % 3)) ? hex(x % 2 ? '#2f7a34' : '#4c9e48') : null))
draw(1, 4, (x, y) => ([[4, 10], [9, 6], [12, 12], [6, 13]].some(([a, b]) => (x - a) ** 2 + (y - b) ** 2 <= 2) ? hex(hash(x, y, 9) < 0.5 ? '#9aa0a8' : '#7b8088') : null))
draw(2, 4, (x, y) => {
  if (x >= 7 && x < 10 && y >= 9 && y < 14) return hex('#efe7d2')
  const d = ((x - 8) / 6) ** 2 + ((y - 8) / 4) ** 2
  return d <= 1 && y < 10 ? hex(hash(x, y, 10) < 0.15 ? '#fbeff0' : '#d63c3c') : null
})
draw(3, 4, (x, y) => {
  const d = ((x - 7.5) / 7.5) ** 2 + ((y - 9) / 7) ** 2
  return d <= 1 ? hex(d > 0.75 ? '#245a28' : (x * 3 + y * 5) % 7 === 0 ? '#d63c3c' : '#3e8a43') : null
})
// row 5: an arrow on a plate, to see the eight ways an alternative can flip and turn it
draw(0, 5, (x, y) => {
  if (x === 0 || y === 0 || x === 15 || y === 15) return hex('#5b6068')
  const arrow = (y >= 6 && y <= 9 && x >= 3 && x <= 9) || (x >= 9 && x <= 13 && Math.abs(y - 7.5) <= 13 - x)
  if (arrow) return hex('#d63c3c')
  if (x <= 3 && y <= 3) return hex('#f2c94c') // a mark in one corner: shows the mirror images apart from the turns
  return hex('#e8e2d0')
})

const png = Buffer.from(encodePng(IMG, IMG, pixels, (d) => zlib.deflateSync(d, { level: 9 })))

// ── the tiles' data ─────────────────────────────────────────────────────────────────────────────

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]
const octagon = (cx, cy, r) => Array.from({ length: 8 }, (_, i) => ({ x: Math.round(cx + r * Math.cos((i * Math.PI) / 4 + Math.PI / 8)), y: Math.round(cy + r * Math.sin((i * Math.PI) / 4 + Math.PI / 8)) }))
const ARROW_ALTS = [
  { id: 1, flipH: true },
  { id: 2, flipV: true },
  { id: 3, transpose: true },
  { id: 4, transpose: true, flipH: true },
  { id: 5, transpose: true, flipV: true },
  { id: 6, flipH: true, flipV: true },
  { id: 7, transpose: true, flipH: true, flipV: true },
]
const META = cleanTilesetMeta({
  atlas: { tileSize: { w: TS, h: TS }, margin: { x: 1, y: 1 }, separation: { x: 1, y: 1 } },
  tiles: {
    '0,0': { data: { ground: 'grass' } },
    '1,0': { data: { ground: 'grass' }, probability: 0.25 },
    '2,0': { data: { ground: 'sand', slow: true } },
    '3,0': { data: { ground: 'wood' } },
    '4,0': { animation: { frames: 4, columns: 0, fps: 3, mode: 'loop' }, collision: 'full', data: { ground: 'water' } },
    // the rail's collision is a strip across the middle; turned alternatives turn it too
    '0,1': { collision: { polygons: [box(0, 10, 32, 22)] }, alternatives: [{ id: 1, transpose: true, flipH: true }] },
    '1,1': { collision: { polygons: [box(8, 8, 32, 24), box(10, 24, 22, 32)] }, alternatives: [{ id: 1, flipH: true }, { id: 2, flipV: true }, { id: 3, flipH: true, flipV: true }] },
    '2,1': { alternatives: [{ id: 1, modulate: '#ff5a6e' }, { id: 2, modulate: '#6aa8ff' }, { id: 3, modulate: '#ffd84a' }] },
    '3,1': { animation: { frames: 3, columns: 0, fps: 6, mode: 'random' } },
    '6,1': { collision: 'full' },
    '7,1': { collision: { polygons: [octagon(16, 17, 12)] } },
    // a tree is drawn from the cell it is painted on up; it blocks at its trunk only
    '0,2': { size: { w: 2, h: 2 }, collision: { polygons: [box(26, 46, 40, 62)] } },
    '2,2': { size: { w: 2, h: 2 }, collision: { polygons: [box(26, 50, 38, 64)] } },
    '4,2': { size: { w: 3, h: 3 }, collision: { polygons: [box(6, 44, 90, 96)] } },
    '0,4': { probability: 0.5 },
    '1,4': { probability: 0.3 },
    '2,4': { probability: 0.2 },
    '3,4': { origin: { x: 0, y: -8 }, z: 1, collision: 'full' },
    '0,5': { alternatives: ARROW_ALTS },
  },
})

// ── the project's custom data layer `slow` and the pattern "Flower bed" ──────────────────────────

const flower = (alt) => ({ tilesetId: TILESET, x: 2, y: 1, ...(alt ? { alt } : {}) })
const FLOWER_BED = {
  id: 'demo-flower-bed',
  name: 'Flower bed',
  size: { w: 3, h: 2 },
  // an empty cell keeps what is under it when the pattern is painted
  cells: { '0,0': flower(1), '1,0': flower(2), '2,0': flower(3), '0,1': flower(3), '2,1': flower(1) },
}
function settingsJson() {
  let current = {}
  try {
    current = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))
  } catch {
    /* none yet */
  }
  const s = cleanTilesetSettings(current)
  const customData = [...s.customData.filter((l) => l.name !== 'slow'), { name: 'slow', type: 'bool' }]
  const patterns = [...s.patterns.filter((p) => p.id !== FLOWER_BED.id), FLOWER_BED]
  return json(cleanTilesetSettings({ customData, patterns }))
}

// ── a scene to place like a tile ────────────────────────────────────────────────────────────────

const POT_ID = idOf('scene/pot')
const potRoot = entityWithComponents(
  { id: POT_ID, type: 'entity', name: 'Flower pot', x: 0, y: 0, components: {}, children: [] },
  {
    Transform: { x: 0, y: 0, depth: 20 },
    Sprite: sprite('objects/flower'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: { states: [state('scene/pot', 'Talk', [['onInteract', { face: false }, say('I am the scene demo/garden-flower. In the TileMap panel\'s Patterns tab, Scene tiles places me on every click, like a tile.', 'Flower pot')]])] },
  },
)
const potScene = { schemaVersion: 12, kind: 'node', root: potRoot, description: 'A flower pot that talks (Tile Garden demo: scene tiles)', icon: 'flower' }

// ── the level ───────────────────────────────────────────────────────────────────────────────────

const W = 30
const H = 20
function seeded(seed) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const random = seeded(20261220)
const tile = (x, y, alt) => ({ tilesetId: TILESET, x, y, ...(alt ? { alt } : {}) })
const at = (list, t) => list.map(([c, r]) => [c, r, t])

const SAND = rect(3, 12, 9, 16)
const DECK = rect(20, 13, 26, 16)
const POND = [...rect(19, 3, 25, 6), ...rect(20, 7, 24, 7), ...rect(20, 2, 24, 2)]
const taken = new Set([...SAND, ...DECK, ...POND].map(([c, r]) => `${c},${r}`))

// ground: grass with flowers now and then (probability), sand and planks
const ground = rect(0, 0, W - 1, H - 1).map(([c, r]) => [c, r, taken.has(`${c},${r}`) && !POND.some(([a, b]) => a === c && b === r) ? (SAND.some(([a, b]) => a === c && b === r) ? tile(2, 0) : tile(3, 0)) : random() < 0.2 ? tile(1, 0) : tile(0, 0)])

// the pen: fence rails (turned for the sides) and corners (flipped)
const FENCE = [
  [2, 7, tile(1, 1)], [8, 7, tile(1, 1, 1)], [2, 10, tile(1, 1, 2)], [8, 10, tile(1, 1, 3)],
  ...[3, 4, 5, 6, 7].flatMap((c) => [[c, 7, tile(0, 1)], [c, 10, tile(0, 1)]]),
  [2, 8, tile(0, 1, 1)], [2, 9, tile(0, 1, 1)], [8, 8, tile(0, 1, 1)],
]
// the flower bed stamped three times (empty cells left alone), the arrows, rocks, stumps, torches, the bush, scatter
const stamp = (c0, r0) => Object.entries(FLOWER_BED.cells).map(([k, t]) => {
  const [x, y] = k.split(',').map(Number)
  return [c0 + x, r0 + y, t]
})
const BEDS = [...stamp(4, 8), ...stamp(11, 13), ...stamp(15, 3)]
const ARROWS = [0, 1, 2, 3, 4, 5, 6, 7].map((alt, i) => [3 + i, 3, tile(0, 5, alt)])
const ROCKS = at([[12, 8], [17, 9], [27, 9]], tile(6, 1))
const STUMPS = at([[11, 6], [26, 11]], tile(7, 1))
const TORCHES = at([[20, 12], [26, 12], [19, 16], [27, 16]], tile(3, 1))
const BUSHES = at([[12, 17], [13, 17], [14, 17]], tile(3, 4))
const busy = new Set([...FENCE, ...BEDS, ...ARROWS, ...ROCKS, ...STUMPS, ...TORCHES, ...BUSHES].map(([c, r]) => `${c},${r}`))
const SCATTER = rect(1, 1, W - 2, H - 2).flatMap(([c, r]) => {
  if (taken.has(`${c},${r}`) || busy.has(`${c},${r}`) || random() > 0.06) return []
  const v = random() * 1.0
  return [[c, r, v < 0.5 ? tile(0, 4) : v < 0.8 ? tile(1, 4) : tile(2, 4)]]
})

// trees and the house: big tiles on a y-sorted TileMapLayer (painted on their bottom-left cell)
const TREES = [
  ...at([[1, 2], [27, 2], [12, 11], [16, 12], [1, 18], [27, 18]], tile(0, 2)),
  ...at([[14, 6], [17, 7], [9, 18], [21, 18]], tile(2, 2)),
]
const HOUSE = [[11, 4, tile(4, 2)]]

const POTS = [[20, 9], [22, 9], [24, 9], [26, 9]].map(([c, r], i) => ({ id: idOf(`pot/${i}`), type: 'instance', name: 'Flower pot', scene: FLOWER_SCENE, x: c * 32 + 16, y: (r + 1) * 32 }))

// The ground reader: Tile Data (ground, slow) under the player, put into a text by Format Text.
function graphOf(seed, build) {
  const id = (key) => idOf(`${seed}/${key}`)
  const pin = (key, out) => ({ $pin: id(key), ...(out ? { out } : {}) })
  return Object.entries(build(pin)).map(([key, [type, params = {}, out = {}, x = 0, y = 0]]) => {
    const node = createGraphNode(type, { params, x, y, id: id(key) })
    node.out = Object.fromEntries(Object.entries(out).map(([port, to]) => [port, id(to)]))
    return node
  })
}
const readerState = {
  id: idOf('reader/state'),
  name: 'Read the ground',
  conditions: [],
  graph: {
    nodes: graphOf('reader', (pin) => ({
      when: ['onInteract', { face: false }, { next: 'say' }, 0, 0],
      ground: ['tileData', { layer: 'ground', at: 'node', target: 'player' }, {}, 0, 200],
      slow: ['tileData', { layer: 'slow', at: 'node', target: 'player' }, {}, 0, 340],
      fmt: ['formatText', { template: 'You stand on {a}. Slow ground: {b}.', a: pin('ground'), b: pin('slow', 'has') }, {}, 260, 220],
      say: ['showText', { speaker: 'Ground reader', text: pin('fmt') }, {}, 520, 0],
    })),
    frames: [],
  },
  solid: null,
  appearance: {},
}

function stations() {
  return [
    sign('welcome', 14, 18, 'Tile Garden', [
      'Everything here is ordinary painted tiles of one tileset, garden16: what a tile is and does is set on the tile itself, in Database › Tilesets › garden16 (Setup, Select, Paint), like Godot\'s TileSet.',
      'Its picture has 16 px tiles with a 1 px margin and separation (Setup › Tile size, Margins, Separation); the editor and the game draw them at the 32 px cell.',
    ]),
    sign('trees', 10, 12, 'Big tiles', [
      'The trees (2 x 2) and the house (3 x 3) are single tiles: Setup › drag over the cells › Merge into one tile. They are painted on their bottom-left cell and grow up from it.',
      'Their layer, "trees and house", has Y Sort on (Properties › TileMapLayer): walk behind a tree and it covers you, walk in front and you cover it.',
      'Each blocks only where its collision polygon is (Select › Physics): the trunk, the walls.',
    ]),
    sign('arrows', 2, 3, 'Alternatives', [
      'These eight arrows are one tile and its seven alternatives: flipped, turned (transpose with a flip is a 90° turn), both. Select › Alternatives makes them; the Tileset panel shows them under the tile it is picked.',
      'The fence uses them too: one corner tile flipped four ways, one rail turned for the sides. The rail\'s collision turns with it.',
      'The flowers are one white tile with three tinted alternatives (Modulate).',
    ]),
    sign('pond', 18, 8, 'Animated tiles', [
      'The pond is one tile with an animation (Select › Animation: 4 frames to the right at 3 fps). The torches on the deck have 3 frames each and start on their own frame (Random start).',
      'Water has Full collision: no walking on it.',
    ]),
    sign('sand', 10, 14, 'Custom data', [
      'Tiles carry custom data (Setup › Custom data layers, then Select or Paint). "ground" is built in: sand, grass, wood and water here. It is the terrain kind On Terrain reads.',
      'Walk onto the sand: an On Terrain node (sand, onto it) slows you down, another (off it) gives your speed back. The sand also has "slow" on.',
      'The Ground reader next to me reads both under you with the Tile Data node (or game.tileData in a script).',
    ]),
    entity('reader', 'Ground reader', 10, 16, { Sprite: sprite('objects/sign'), Collider: SOLID_BOX, Area: padArea(), Event: { states: [readerState] } }),
    sign('beds', 14, 15, 'Patterns', [
      'The three flower beds are one pattern, "Flower bed": the TileMap panel\'s Patterns tab saves the brush (tiles picked or right-dragged on the map) and paints it with any tool.',
      'Its empty cell keeps what is under it.',
    ]),
    sign('scatter', 7, 2, 'Probability', [
      'Grass with flowers, tufts, pebbles and mushrooms come by probability: pick several tiles, Random mode, and each is picked by its Probability (Select › Probability). Density paints only a share of the cells.',
      'The bush stands a little higher than its cell (Rendering › Texture origin) and draws over its neighbours (Z index 1).',
    ]),
    sign('pots', 23, 11, 'Scene tiles', [
      'The flower pots are a scene, demo/garden-flower, placed with Scene tiles (the Patterns tab): every click places another one. Talk to them.',
    ]),
    entity('slow-sand', 'Slow sand', 0, 0, {
      Event: {
        states: [
          state('slow-sand', 'Slow on sand', [
            ['onTerrain', { terrain: 'sand', when: 'enter', who: 'player' }, ['setMoveSpeed', { target: 'player', speed: 70 }]],
            ['onTerrain', { terrain: 'sand', when: 'exit', who: 'player' }, ['setMoveSpeed', { target: 'player', speed: 150 }]],
          ]),
        ],
      },
    }),
    entity('way-out', 'Way out', 15, 19, {
      Area: padArea(),
      Event: { states: [state('way-out', 'Leave', [['onEnter', { who: 'player' }, ['setMoveSpeed', { target: 'player', speed: 150 }], ['warp', { map: 'pokecentre', x: PAD.x, y: PAD.y - 1, facing: 'up', fade: true }]]])] },
    }),
  ]
}

function gardenMap() {
  const border = outline(0, 0, W - 1, H - 1).filter(([c, r]) => !(c === 15 && r === H - 1))
  return {
    name: 'Tile Garden',
    width: W,
    height: H,
    schemaVersion: 12,
    nodes: [
      {
        id: idOf('ground'),
        type: 'group',
        name: 'Ground',
        children: [
          tileLayer('ground', 'ground', ground, W),
          tileLayer('pond', 'pond', at(POND, tile(4, 0)), W),
          tileLayer('details', 'details', [...FENCE, ...BEDS, ...ARROWS, ...ROCKS, ...STUMPS, ...TORCHES, ...BUSHES, ...SCATTER], W),
          tileLayer('stones', 'stones', border.map(([c, r]) => [c, r, T.stone]), W),
        ],
      },
      tileLayer('trees', 'trees and house', [...TREES, ...HOUSE], W, { ySort: true }),
      { id: idOf('pots'), type: 'group', name: 'Flower pots', children: POTS },
      { id: idOf('stations'), type: 'group', name: 'Stations', children: stations() },
      collisionLayer('collision', border, W),
    ],
  }
}

writeOutputs([
  [path.join(TILESET_DIR, TILESET), png, { once: true }],
  [path.join(TILESET_DIR, 'garden16.json'), json({ name: 'garden16', ...META }), { once: true }],
  [SETTINGS_FILE, settingsJson()],
  [path.join(PROJECT, 'scenes', `${FLOWER_SCENE}.json`), json(potScene)],
  levelOutput(MAP_ID, gardenMap()),
  pokecentreOutput((map) => withPokecentrePad(map, kit, { name: 'To the Tile Garden', col: PAD.x, row: PAD.y, warp: { map: MAP_ID, x: ARRIVAL.x, y: ARRIVAL.y } })),
])
