#!/usr/bin/env node
// Builds Tile Valley (the level scene project/scenes/maps/demo-tiles.json): everything the tiles, terrains, pictures and looks of a
// map can do, in six yards and a row of fields around a cobbled road (docs/tilesets.md, docs/looks.md, docs/maps.md):
//
//   Garden (top left)      one tileset, garden16 (16 px art, margins): big tiles, alternatives, probability, animations, collision,
//                          custom data, a pattern, a scene placed like a tile;
//   Meadow (top middle)    terrains painted by the solver: corners, sides, corners and sides, and scattered tiles;
//   Cliffs (top right)     tall tiles: a corners set with stairs, two 47-tile cliffs;
//   Studio (bottom left)   pictures (flipped, cropped, turned), drop shadows, looks, shaders, and the time profiles of the whole map;
//   Trails (bottom middle) TileMaps of 32, 16 and 8 px cells;
//   Works (bottom right)   concrete walls, their stairs (saved patterns), a pipe walkway;
//   Fields (below them)    scatter: a meadow to walk through, the layouts and winds side by side, a pine wood.
//
// Past the left edge and above the map the editor shows sketches that the game does not get (docs/maps.md "The infinite canvas").
// The right edge is connected to the Scene Village (scripts/demos/scenes.mjs, the map group in kit.mjs `NEIGHBOURS`).
//
//   node scripts/demos/tiles.mjs          writes the map, the tilesets drawn in art/ (only when missing), the flower pot scene, the
//                                         "Flower bed" pattern and the `slow` custom data layer, and the Pokécentre's pads
//   node scripts/demos/tiles.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/ (the editor autosaves the maps it has open). It rewrites the whole map (edits made to it in
// the editor are lost). Then `node scripts/export-maps.mjs --write --only demo-tiles --force` and `npm run assets:sync` copy it to
// the game (`?map=demo-tiles`).

import fs from 'node:fs'
import path from 'node:path'
import { CLOCK_PROFILE } from '../../shared/timeProfiles.ts'
import { cellsPerTile, storedCellSize } from '../../shared/cellKeys.ts'
import { LOOK_PRESETS } from '../../shared/look/presets.ts'
import { cleanTilesetSettings } from '../../shared/tileset.ts'
import { entityWithComponents } from '../../shared/sceneEntity.ts'
import { NEIGHBOURS, PROJECT, SOLID_BOX, T, demoKit, groupOf, groupsOutput, hubOutput, json, levelOutput, minus, outline, padArea, rect, say, sprite, writeOutputs } from './kit.mjs'
import { key, paintTerrain, painter, seeded, terrainSets } from './terrain.mjs'
import { GARDEN, gardenFiles } from './art/garden16.mjs'
import { MEADOW, meadowFiles } from './art/meadow.mjs'
import { CLIFFS, cliffFiles } from './art/cliffs.mjs'

const MAP_ID = 'demo-tiles'
const { w: W, h: H } = NEIGHBOURS[MAP_ID]
const SETTINGS_FILE = path.join(PROJECT, 'tileset-settings.json')
const FLOWER_SCENE = 'demo/garden-flower'
const kit = demoKit('tile-valley')
const { idOf, state, choiceState, graphState, entity, sign, wayOut, tileLayer, collisionLayer, scatterNode } = kit

// ── tools ───────────────────────────────────────────────────────────────────────────────────────

const random = seeded(20261223)
const at = (cells, t) => cells.map(([c, r]) => [c, r, t])
const px = (col) => col * 32
const terrain = (tileset, cells) => paintTerrain(tileset, cells, random)

/** A TileMap of the cells that are on the map; `cellSize` px cells (its columns and rows count its own cells). */
function layer(seed, name, cells, { cellSize = 32, ...extra } = {}) {
  const per = cellsPerTile({ cellSize })
  const inside = cells.filter(([c, r]) => c >= 0 && r >= 0 && c < W * per && r < H * per)
  return tileLayer(seed, name, inside, W * per, cellSize === 32 ? extra : { cellSize: storedCellSize(cellSize), ...extra })
}

/** A TileMap keyed by offsets from the map's first tile, so its cells may lie outside the map. */
function offsetLayer(seed, name, cells) {
  const data = {}
  for (const [col, row, t] of cells) data[key([col, row])] = t
  return { id: idOf(`layer/${seed}`), type: 'tile', name, data, cellAnchor: { x: 16, y: 32 } }
}

const line = (c0, r0, c1, r1) => {
  const n = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0))
  return Array.from({ length: n + 1 }, (_, i) => [c0 + Math.sign(c1 - c0) * i, r0 + Math.sign(r1 - r0) * i])
}
const round = (c0, r0, c1, r1) => rect(c0, r0, c1, r1).filter(([c, r]) => !((c === c0 || c === c1) && (r === r0 || r === r1)))

/** A saved pattern (project/tileset-settings.json) stamped with its top-left cell at (c0, r0). */
const patterns = [...cleanTilesetSettings(JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))).patterns]
function stamp(pattern, c0, r0) {
  const p = typeof pattern === 'string' ? patterns.find((q) => q.id === pattern) : pattern
  if (!p) throw new Error(`no pattern ${pattern} in project/tileset-settings.json`)
  return Object.entries(p.cells).map(([k, t]) => {
    const [x, y] = k.split(',').map(Number)
    return [c0 + x, r0 + y, t]
  })
}

/** Everything a yard adds to the map: tile layers of the ground, layers above it, what stands on it, cells that block. */
const yard = (parts) => ({ ground: [], above: [], things: [], solid: [], ...parts })

// ── the project's custom data layer `slow`, the pattern "Flower bed", the flower pot scene ───────

const garden = (x, y, alt) => ({ tilesetId: GARDEN, x, y, ...(alt ? { alt } : {}) })
const FLOWER_BED = {
  id: 'demo-flower-bed',
  name: 'Flower bed',
  size: { w: 3, h: 2 },
  // an empty cell keeps what is under it when the pattern is painted
  cells: { '0,0': garden(2, 1, 1), '1,0': garden(2, 1, 2), '2,0': garden(2, 1, 3), '0,1': garden(2, 1, 3), '2,1': garden(2, 1, 1) },
}
// ── What grows in the Fields, also saved as presets (Properties > Presets of a Scatter node) ──
const plant = (name, weight = 10, extra = {}) => ({ id: name, graphicId: `plants/${name}.png`, weight, ...extra })
const pine = (name, extra) => ({ id: name, graphicId: `forest/${name}.png`, still: 0.3, solid: { width: 18, height: 10 }, shadow: 'outline', ...extra })
const MEADOW_RECIPE = {
  plants: [plant('grass-tall', 34), plant('grass-wide', 34), plant('grass-short', 26), plant('grass-dry', 14), plant('flower-red', 4), plant('flower-blue', 4)],
  spacingX: 20,
  spacingY: 11,
  contact: { cover: 0.1, bend: 0.7, reach: 22, leaves: '#8fa36c' },
  ground: 'tall grass',
}
const PINE_RECIPE = {
  plants: [pine('pine-young', { weight: 10 }), pine('pine', { weight: 5 })],
  spacingX: 74,
  spacingY: 50,
  jitter: 0.6,
  wind: { style: 'wave', strength: 0.03, speed: 0.25, delay: 0.06, pixels: false },
  contact: { cover: 0, bend: 0 },
}
/** Dried meadow, bright yellow, of every height; light young grass; grass over one's head. Presets only: no field of this map has them. */
const field = (plants, spacingX, spacingY, leaves, contact = {}) => ({ plants, spacingX, spacingY, contact: { cover: 0.1, bend: 0.7, reach: 22, leaves, ...contact }, ground: 'tall grass' })
const GOLDEN_RECIPE = field([plant('grass-gold', 40), plant('grass-gold-high', 14), plant('grass-gold-short', 24), plant('grass-dry', 14)], 20, 11, '#c7b85b')
const LIGHT_RECIPE = field([plant('grass-light', 40), plant('grass-light-high', 8), plant('grass-light-short', 30), plant('grass-tall', 8), plant('flower-blue', 3)], 20, 11, '#97b761')
const WILD_RECIPE = field([plant('grass-giant', 26), plant('grass-high', 34), plant('grass-dry-giant', 8), plant('grass-tall', 20)], 20, 12, '#8fa36c', { cover: 0.35, reach: 26 })
const SHORT_RECIPE = field([plant('grass-stubble', 40), plant('grass-short', 24), plant('grass-light-short', 14)], 20, 11, '', { cover: 0 })
const THIN_RECIPE = field([plant('grass-tall-sparse', 34), plant('grass-short-sparse', 30), plant('grass-light-sparse', 10), plant('grass-dry-sparse', 12), plant('flower-red', 3)], 24, 14, '#8fa36c')
const PRESETS = [
  { id: 'demo-meadow', name: 'Meadow', recipe: MEADOW_RECIPE },
  { id: 'demo-golden-meadow', name: 'Golden meadow', recipe: GOLDEN_RECIPE },
  { id: 'demo-light-meadow', name: 'Light meadow', recipe: LIGHT_RECIPE },
  { id: 'demo-wild-grass', name: 'Wild grass, very tall', recipe: WILD_RECIPE },
  { id: 'demo-short-grass', name: 'Short grass', recipe: SHORT_RECIPE },
  { id: 'demo-thin-meadow', name: 'Thin meadow', recipe: THIN_RECIPE },
  { id: 'demo-pine-forest', name: 'Pine forest', recipe: PINE_RECIPE },
]

function settingsJson() {
  const s = cleanTilesetSettings(JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')))
  const customData = s.customData.some((l) => l.name === 'slow') ? s.customData : [...s.customData, { name: 'slow', type: 'bool' }]
  const kept = s.patterns.some((p) => p.id === FLOWER_BED.id) ? s.patterns.map((p) => (p.id === FLOWER_BED.id ? FLOWER_BED : p)) : [...s.patterns, FLOWER_BED]
  const saved = s.scatter ?? []
  const scatter = [...saved.map((p) => PRESETS.find((q) => q.id === p.id) ?? p), ...PRESETS.filter((q) => !saved.some((p) => p.id === q.id))]
  return json(cleanTilesetSettings({ customData, patterns: kept, scatter }))
}

const potScene = {
  schemaVersion: 12,
  kind: 'node',
  root: entityWithComponents(
    { id: idOf('scene/pot'), type: 'entity', name: 'Flower pot', x: 0, y: 0, components: {}, children: [] },
    {
      Transform: { x: 0, y: 0, depth: 20 },
      Sprite: sprite('objects/flower'),
      Collider: SOLID_BOX,
      Area: padArea(),
      Event: { states: [state('scene/pot', 'Talk', [['onInteract', { face: false }, say('I am the scene demo/garden-flower. In the TileMap panel\'s Patterns tab, Scene tiles places me on every click, like a tile.', 'Flower pot')]])] },
    },
  ),
  description: 'A flower pot that talks (Tile Valley: scene tiles)',
  icon: 'flower',
}

// ── garden: what one tile can be (columns 1-18, rows 1-16) ───────────────────────────────────────

function gardenYard() {
  const pond = [...rect(13, 2, 16, 2), ...rect(12, 3, 17, 5), ...rect(13, 6, 16, 6)]
  const sand = rect(2, 10, 6, 14)
  const deck = rect(12, 12, 17, 15)
  const special = new Map([...at(sand, garden(2, 0)), ...at(deck, garden(3, 0))].map((c) => [key(c), c[2]]))
  // grass with flowers now and then (probability), up to the middle of the roads
  const ground = rect(0, 0, 19, 17).map(([c, r]) => [c, r, special.get(key([c, r])) ?? (random() < 0.2 ? garden(1, 0) : garden(0, 0))])

  // the pen: fence rails (turned for the sides) and corners (flipped); its gate is on the right
  const fence = [
    [2, 5, garden(1, 1)], [8, 5, garden(1, 1, 1)], [2, 8, garden(1, 1, 2)], [8, 8, garden(1, 1, 3)],
    ...[3, 4, 5, 6, 7].flatMap((c) => [[c, 5, garden(0, 1)], [c, 8, garden(0, 1)]]),
    [2, 6, garden(0, 1, 1)], [2, 7, garden(0, 1, 1)], [8, 6, garden(0, 1, 1)],
  ]
  const beds = [...stamp(FLOWER_BED, 4, 6), ...stamp(FLOWER_BED, 9, 15), ...stamp(FLOWER_BED, 14, 10)]
  const arrows = [0, 1, 2, 3, 4, 5, 6, 7].map((alt, i) => [2 + i, 2, garden(0, 5, alt)])
  const rocks = at([[10, 4], [18, 12]], garden(6, 1))
  const stumps = at([[18, 1]], garden(7, 1))
  const torches = at([[12, 12], [17, 12], [12, 15], [17, 15]], garden(3, 1))
  const bushes = at([[4, 16], [5, 16], [6, 16]], garden(3, 4))
  const details = [...fence, ...beds, ...arrows, ...rocks, ...stumps, ...torches, ...bushes]
  const busy = new Set([...details, ...pond, ...sand, ...deck].map(key))
  const scatter = rect(1, 1, 18, 16).flatMap(([c, r]) => {
    if (busy.has(key([c, r])) || random() > 0.06) return []
    const v = random()
    return [[c, r, v < 0.5 ? garden(0, 4) : v < 0.8 ? garden(1, 4) : garden(2, 4)]]
  })
  // big tiles on a y-sorted TileMap (painted on their bottom-left cell)
  const trees = [...at([[14, 9], [17, 9], [1, 16]], garden(0, 2)), ...at([[8, 14], [17, 11]], garden(2, 2)), [10, 10, garden(4, 2)]]
  const pots = [[13, 13], [16, 13]].map(([c, r], i) => kit.instance(`pot/${i}`, 'Flower pot', FLOWER_SCENE, c, r))

  return yard({
    ground: [layer('garden', 'garden', ground), layer('garden/pond', 'garden pond', at(pond, garden(4, 0))), layer('garden/details', 'garden details', [...details, ...scatter])],
    above: [layer('garden/trees', 'trees and house', trees, { ySort: true })],
    things: [
      sign('garden', 10, 12, 'Garden: one tileset', [
        'Everything in this yard is painted from one tileset, garden16: what a tile is and does is set on the tile itself, in Database › Tilesets › garden16 (Setup, Select, Paint).',
        'Its picture has 16 px tiles with a 1 px margin and separation (Setup › Tile size, Margins, Separation); the editor and the game draw them at the 32 px cell.',
      ]),
      sign('trees', 13, 10, 'Big tiles', [
        'The trees (2 x 2) and the house (3 x 3) are single tiles: Setup › drag over the cells › Merge into one tile. They are painted on their bottom-left cell and grow up from it.',
        'Their layer has Y Sort on: walk behind a tree and it covers you, walk in front and you cover it. Each blocks only where its collision polygon is: the trunk, the walls.',
      ]),
      sign('arrows', 1, 3, 'Alternatives', [
        'These eight arrows are one tile and its seven alternatives: flipped, turned, both (Select › Alternatives).',
        'The fence uses them too: one corner tile flipped four ways, one rail turned for the sides. The flowers are one white tile with three tinted alternatives (Modulate).',
      ]),
      sign('pond', 11, 5, 'Animated tiles', [
        'The pond is one tile with an animation (Select › Animation: 4 frames at 3 fps). The torches on the deck have 3 frames and start on their own frame (Random start).',
        'Water has Full collision: no walking on it.',
      ]),
      sign('sand', 7, 11, 'Custom data', [
        'Tiles carry custom data (Setup › Custom data layers). "ground" is built in: sand, grass, wood and water here. It is the terrain kind On Terrain reads.',
        'Walk onto the sand: an On Terrain node (sand, onto it) slows you down, another (off it) gives your speed back.',
        'The Ground reader below reads what is under you with the Tile Data node (game.tileData in a script).',
      ]),
      entity('reader', 'Ground reader', 7, 13, {
        Sprite: sprite('objects/sign'),
        Collider: SOLID_BOX,
        Area: padArea(),
        Event: { states: [graphState('reader', 'Read the ground', (pin) => ({
          when: ['onInteract', { face: false }, { next: 'say' }, 0, 0],
          ground: ['tileData', { layer: 'ground', at: 'node', target: 'player' }, {}, 0, 200],
          slow: ['tileData', { layer: 'slow', at: 'node', target: 'player' }, {}, 0, 340],
          fmt: ['formatText', { template: 'You stand on {a}. Slow ground: {b}.', a: pin('ground'), b: pin('slow', 'has') }, {}, 260, 220],
          say: ['showText', { speaker: 'Ground reader', text: pin('fmt') }, {}, 520, 0],
        }))] },
      }),
      sign('beds', 12, 16, 'Patterns', [
        'The three flower beds are one pattern, "Flower bed": the TileMap panel\'s Patterns tab saves the brush and paints it with any tool. Its empty cell keeps what is under it.',
      ]),
      sign('scatter', 7, 16, 'Probability', [
        'Grass with flowers, tufts, pebbles and mushrooms come by probability: pick several tiles, Random mode, and each is picked by its Probability. Density paints only a share of the cells.',
        'The bush beside me stands a little higher than its cell (Texture origin) and draws over its neighbours (Z index 1).',
      ]),
      sign('pots', 14, 14, 'Scene tiles', ['The flower pots are a scene, demo/garden-flower, placed with Scene tiles (the Patterns tab): every click places another one. Talk to them.']),
      ...pots,
      entity('slow-sand', 'Slow sand', 0, 0, {
        Event: { states: [state('slow-sand', 'Slow on sand', [
          ['onTerrain', { terrain: 'sand', when: 'enter', who: 'player' }, ['setMoveSpeed', { target: 'player', speed: 70 }]],
          ['onTerrain', { terrain: 'sand', when: 'exit', who: 'player' }, ['setMoveSpeed', { target: 'player', speed: 150 }]],
        ])] },
      }),
    ],
  })
}

// ── meadow: terrains (columns 21-38, rows 1-16) ──────────────────────────────────────────────────

function meadowYard() {
  const [CORNERS, SIDES, BLOB] = terrainSets('meadow')
  const ground = painter(CORNERS, MEADOW, random)
  ground.paint(rect(20, 0, 39, 17), 'grass')
  const pond = [...round(31, 3, 37, 7), ...rect(33, 2, 36, 2)]
  ground.paint(pond, 'water')
  const road = [...line(21, 11, 35, 11), ...line(28, 10, 28, 5), ...line(35, 10, 35, 9)]
  ground.paint(road, 'path')
  // trails on their own layer: two side by side painted as paths (they stay apart), then a crossing one painted with Connect
  const trails = painter(SIDES, MEADOW, random)
  trails.path([...line(22, 2, 26, 2), ...line(26, 3, 26, 5)], 'trail')
  trails.path([...line(22, 3, 25, 3), ...line(25, 4, 25, 6)], 'trail')
  trails.paint([...line(22, 8, 25, 8), ...line(23, 6, 23, 9)], 'trail')
  const tall = painter(BLOB, MEADOW, random)
  tall.paint([...rect(22, 13, 26, 15), ...rect(23, 12, 24, 12)], 'tall')
  tall.paint([...rect(32, 13, 37, 14), ...rect(35, 15, 37, 16)], 'tall')

  const busy = new Set([...pond, ...road, ...trails.list(), ...tall.list()].map(key))
  const decor = [4, 5, 6, 7].map((x) => ({ tilesetId: MEADOW, x, y: 4 }))
  const flowers = rect(21, 1, 38, 16).flatMap(([c, r]) => {
    const g = ground.cells.get(key([c, r]))
    if (busy.has(key([c, r])) || g?.x !== 0 || g?.y !== 0 || random() > 0.08) return []
    return [[c, r, decor[Math.floor(random() * decor.length)]]]
  })
  return yard({
    ground: [layer('meadow', 'meadow', ground.list()), layer('meadow/trails', 'meadow trails', trails.list()), layer('meadow/tall', 'tall grass', tall.list()), layer('meadow/flowers', 'meadow flowers', flowers)],
    solid: pond,
    things: [
      sign('meadow', 22, 16, 'Meadow: terrains', [
        'Every tile of this yard was painted with a terrain brush: Grass, Path, Water, Trail and Tall grass. Nothing was picked tile by tile.',
        'In the editor, pick a terrain in the Terrains tab and paint: the editor chooses each tile from its neighbours. The terrains are set up once per tileset, in Database › Tilesets › meadow › Terrains.',
      ]),
      sign('path', 30, 9, 'Corners', [
        'The path and the pond are one Match corners set: each tile says which ground is on its four corners, so grass blends into path and water.',
        'Grass is the set\'s first terrain, its background: painting a path on an empty layer still draws its grass edge.',
      ]),
      sign('trails', 27, 8, 'Sides', [
        'The trails are a Match sides set: a trail one tile wide works.',
        'The two trails above touch but stay apart: they were painted with Path, which joins cells only along the stroke. The cross was painted with Connect: it joins everything it touches.',
      ]),
      sign('tall', 28, 14, 'Corners and sides', [
        'The tall grass is a Match corners and sides set: the 47 tiles of a patch with its edges, corners and inner corners. It is drawn over the meadow on its own layer.',
      ]),
      sign('flowers', 30, 13, 'Scatter', ['The flowers and rocks were scattered: pick several tiles, Random mode, and lower the Density in the toolbar. The brush fills only that share of the cells.']),
    ],
  })
}

// ── cliffs: tall tiles (columns 41-58, rows 1-16) ────────────────────────────────────────────────

function cliffYard() {
  const cliff = (x, y) => ({ tilesetId: CLIFFS, x, y })
  const [set] = terrainSets('cliffs')
  const high = painter(set, CLIFFS, random)
  // the plateau: three shelves of different depth, a lower terrace in front of the middle one
  high.paint([...rect(41, 1, 46, 5), ...rect(47, 1, 54, 3), ...rect(55, 1, 58, 6)], 'high')
  high.paint(rect(48, 4, 51, 7), 'high')
  // stairs: on an edge cell, they replace its cliff
  for (const cell of [[43, 6], [56, 7], [49, 8]]) high.cells.set(key(cell), cliff(0, 4))
  const low = rect(40, 0, 59, 17).map(([c, r]) => [c, r, random() < 0.15 ? cliff(1, 4) : cliff(0, 0)])
  return yard({
    ground: [
      layer('cliffs/low', 'low ground', low),
      layer('cliffs', 'cliffs', high.list().filter(([c]) => c > 40)),
      layer('cliffs/earth', 'earth cliff', terrain('earthcliff', [...rect(42, 12, 46, 14), ...rect(43, 11, 45, 11)])),
      layer('cliffs/mossy', 'mossy cliff', terrain('mossycliff', [...rect(52, 12, 57, 13), ...rect(52, 14, 54, 14)])),
    ],
    things: [
      sign('cliffs', 46, 9, 'Cliffs: tall tiles', [
        'The cliffs are painted with one terrain brush: High ground, on the "cliffs" layer above the low ground. The plateau\'s edges and rock faces follow.',
        'Every tile where high ground meets low ground is 1 x 2 cells: its top half is the edge, its bottom half the rock face. Its texture origin (y + 32) hangs it into the cell below; its collision is a polygon on the face.',
      ]),
      sign('stairs', 53, 9, 'Stairs', ['The stairs are a tall tile too, painted over an edge cell by hand (Tiles tab), with no collision: the way up.']),
      sign('blobs', 49, 13, '47-tile cliffs', [
        'The earth cliff on the left and the mossy one on the right are Match corners and sides sets of 47 tiles, with their rock face drawn below the south edge.',
        'You paint only the top; the face comes with it.',
      ]),
    ],
  })
}

// ── studio: pictures, shadows, looks and shaders (columns 1-18, rows 19-34) ──────────────────────

const PROPS = 'images/city-exports/props'
const preset = (id) => structuredClone(LOOK_PRESETS.find((p) => p.id === id).look)
const lookNode = (seed, look, name = 'Look') => ({ id: idOf(`look/${seed}`), type: 'look', name, look })
const picture = (seed, name, graphicId, x, y, extra = {}, look = null) => ({ id: idOf(`picture/${seed}`), type: 'picture', name, graphicId, x, y, ...extra, ...(look ? { children: [lookNode(seed, look)] } : {}) })
const LAMP = { col: 9, row: 29 }

/** The whole map's look: nothing by day; a sunset and a night, whose mask is the pool of light around the lamp. */
const MAP_LOOK = {
  profiles: {
    sunset: preset('sunset'),
    night: {
      ...preset('night'),
      masks: [{
        id: idOf('look/lamp'),
        name: 'Lamp light',
        components: [{ id: idOf('look/lamp/circle'), type: 'radial', mode: 'add', cx: px(LAMP.col) + 16, cy: px(LAMP.row) + 16, rx: 150, ry: 120, feather: 0.8 }],
        adjust: { exposure: 1.5, saturation: 30, overlay: { color: '#ffb35c', amount: 55, mode: 'color' } },
      }],
    },
  },
}

function studioYard() {
  const pool = rect(12, 28, 17, 33)
  const jetty = rect(14, 26, 15, 31)
  const x = (col) => px(col) + 16
  const y = (row) => px(row + 1)
  const setProfile = (profile) => ['setLookProfile', { profile, ms: 1200, wait: true }]
  return yard({
    ground: [
      layer('studio', 'studio grass', terrain('gardengrass', rect(1, 19, 18, 34))),
      { ...layer('studio/pool', 'ripple pool', at(pool, T.water)), children: [lookNode('pool', { default: { adjust: { temperature: -15, saturation: 15 }, shaders: [{ id: idOf('look/pool/ripple'), shader: 'samples/water-ripple', params: { amplitude: 2, wavelength: 28, speed: 2 } }] } })] },
      { ...layer('studio/jetty', 'jetty', at(jetty, garden(3, 0))), children: [lookNode('jetty', { default: { shadow: { x: 8, y: 10, softness: 4, opacity: 55 } } })] },
      layer('studio/lamp', 'lamp', [[LAMP.col, LAMP.row, garden(3, 1)]]),
    ],
    solid: [...minus(pool, jetty), ...rect(2, 22, 5, 23), ...rect(8, 23, 9, 23), [11, 23], [13, 23], [15, 23], [17, 23], ...[2, 4, 6].map((c) => [c, 28])],
    above: [
      {
        id: idOf('studio/props'),
        type: 'group',
        name: 'Pictures with shadows',
        ySort: true,
        children: [
          lookNode('props', { default: { shadow: { x: 9, y: 5, softness: 4, opacity: 45 } } }),
          picture('truck', 'Truck', 'images/wrecked-truck.png', px(4), y(23)),
          picture('cab', 'Truck, cropped', 'images/wrecked-truck.png', px(9), y(23), { crop: { x: 0, y: 0, w: 64, h: 80 }, flipX: true }),
          picture('box', 'Post box', `${PROPS}/postbox.png`, x(11), y(23)),
          picture('box-hard', 'Post box, hard shadow', `${PROPS}/postbox.png`, x(13), y(23), {}, { default: { shadow: { x: 16, y: 0, softness: 0, opacity: 60, color: '#3a2a6a' } } }),
          picture('box-none', 'Post box, no shadow', `${PROPS}/postbox.png`, x(15), y(23), {}, { default: { shadow: { x: 0, y: 0, off: true } } }),
          picture('crate-turned', 'Crate, turned', `${PROPS}/crate.png`, x(17), y(23), { rotation: 20 }),
          picture('maple', 'Maple', 'images/neo/maple.png', x(8), y(33)),
        ],
      },
      {
        id: idOf('studio/pumps'),
        type: 'group',
        name: 'One picture, four looks',
        children: [
          picture('pump', 'Pump', `${PROPS}/pump.png`, x(2), y(28)),
          picture('pump-sepia', 'Pump, graded', `${PROPS}/pump.png`, x(4), y(28), {}, { default: { adjust: { saturation: -70, temperature: 55, contrast: 15, fade: 12 } } }),
          picture('pump-hologram', 'Pump, hologram', `${PROPS}/pump.png`, x(6), y(28), {}, { default: { shaders: [{ id: idOf('look/pump/hologram'), shader: 'samples/hologram', params: { tintAmt: 0.8, lineSize: 2, flicker: 0.3, glitch: 0.4 } }] } }),
        ],
      },
    ],
    things: [
      sign('studio', 7, 20, 'Studio: pictures and looks', [
        'Besides tiles, a map holds pictures (Sprites), placed anywhere to the pixel. Here a truck, the same truck cropped and flipped, and a crate turned by 20 degrees.',
        'A Look node grades what holds it: the map, a TileMap, a Node full of pictures, or one picture.',
      ]),
      sign('shadows', 12, 25, 'Drop shadows', [
        'All these pictures get their shadow from one Look on the Node that holds them. The second post box has a Look of its own with a hard violet shadow, the third switches its shadow off.',
        'The jetty below is a TileMap with a shadow: it falls on the water.',
      ]),
      sign('grades', 7, 26, 'One picture, three looks', ['The same pump three times: as it is, graded to old photo colours, and with the shader "Hologram". The picture file is never changed.']),
      sign('ripple', 11, 31, 'Shaders', ['The pool is plain still water: the shader "Water ripple" on its TileMap\'s Look makes it move. The samples are in project/shaders; the Shaders page edits them and makes new ones.']),
      entity('sundial', 'Sundial', 9, 26, {
        Sprite: sprite('objects/pokeball'),
        Collider: SOLID_BOX,
        Area: padArea(),
        Event: { states: [choiceState('sundial', 'Time of day', [['Sunset', setProfile('sunset')], ['Night', setProfile('night')], ['Day', setProfile('day')], ['By the clock', setProfile(CLOCK_PROFILE)]])] },
      }),
      sign('profiles', 10, 27, 'Time profiles', [
        'The ball is a sundial: Set Time Profile switches every look and light to its version for that time of day (Day, Sunset, Night), slowly. The game then stays in it until By the clock is picked, or you leave.',
        'By night, look at the lamp below: a mask of the map\'s Look keeps a circle around it warm and bright.',
      ]),
    ],
  })
}

// ── trails: cells of three sizes (columns 21-38, rows 19-34) ─────────────────────────────────────

function trailYard() {
  /** The cells of a trail through corner points, `wide` cells across. */
  const trail = (points, wide = 1) => points.slice(1).flatMap(([c1, r1], i) => {
    const [c0, r0] = points[i]
    return rect(Math.min(c0, c1), Math.min(r0, r1), Math.max(c0, c1) + wide - 1, Math.max(r0, r1) + wide - 1)
  })
  // In 16 px cells: tile (c, r) is the cells (2c, 2r) to (2c + 1, 2r + 1).
  const trails = [
    ...trail([[42, 54], [56, 54]], 2), // the cart track from the road to the square
    ...trail([[48, 54], [48, 60]], 2), // and down to the mud
    ...rect(55, 52, 60, 57), // the square
    ...trail([[60, 55], [75, 55], [75, 40], [59, 40], [59, 52]]), // a footpath round the cliff
    ...trail([[45, 54], [45, 42], [56, 42], [56, 52]]), // and one to the north
  ]
  const ring = (c, r) => outline(c, r, c + 3, r + 3)
  return yard({
    ground: [
      layer('trails/mud', 'mud', terrain('mud', rect(22, 30, 26, 33))),
      layer('trails', 'trails (16 px)', terrain('dirtpath16', trails), { cellSize: 16 }),
      layer('trails/big', 'ring (32 px)', terrain('dirtpath16', ring(28, 30))),
      layer('trails/normal', 'ring (16 px)', terrain('dirtpath16', ring(66, 62)), { cellSize: 16 }),
      layer('trails/small', 'ring (8 px)', terrain('dirtpath16', ring(144, 126)), { cellSize: 8 }),
      layer('trails/rock', 'rock cliff', terrain('rockcliff', rect(32, 21, 36, 24))),
    ],
    things: [
      sign('trail-cells', 25, 23, 'Trails: cell sizes', [
        'The grass, the mud and the rock are painted on TileMaps of 32 px cells. The trails are on a TileMap of 16 px cells: four to a tile, so a path can be half a tile wide.',
        'Pick 16 beside "Cell" in the top toolbar, then the terrain Dirt Path, and paint: the editor makes a 16 px TileMap, or goes to the one that is there.',
      ]),
      sign('sizes', 34, 29, 'Three sizes', [
        'One terrain on TileMaps of 32, 16 and 8 px cells. A tile always fills its cell, so the same art draws at double, normal and half size (Properties › TileMap › Cell size).',
      ]),
    ],
  })
}

// ── works: walls with stairs, a walkway (columns 41-58, rows 19-34) ──────────────────────────────

function worksYard() {
  // a flight of stairs brings its landing, the floor's last column: the floor's own cells there go
  const tall = terrain('ledgewall-tall', rect(42, 20, 48, 21)).filter(([c]) => c < 48)
  const short = terrain('ledgewall-short', rect(42, 29, 46, 30)).filter(([c]) => c < 46)
  return yard({
    ground: [
      layer('works', 'stone floor', terrain('pipefloor', rect(41, 19, 58, 34))),
      layer('works/tall', 'tall wall', tall),
      layer('works/short', 'short wall', short),
      layer('works/walkway', 'pipe walkway', terrain('pipewall', rect(53, 27, 57, 28))),
      layer('works/stairs', 'stairs', [...stamp('ledge-stairs-tall-right', 48, 20), ...stamp('ledge-stairs-short-right', 46, 29)]),
    ],
    things: [
      sign('works', 54, 22, 'Works: walls', [
        'The concrete walls are terrains too: you paint the floor, its low rail, the posts at the corners and the brick face below come with it. The tall wall\'s face is four cells high, the short one\'s two.',
        'The stairs are saved patterns ("Stairs tall, down right"...), stamped at the end of a wall.',
      ]),
      sign('walkway', 51, 27, 'Walkway', ['The pipe walkway has a railing on three sides and stays open to the north: walk onto it from above. Lamps stand where a railing ends.']),
    ],
  })
}

// ── fields: scatter (rows 37-48) ───────────────────────────────────────────────────────────────

function fieldsYard() {
  const grow = (seed, name, cells, recipe, extra) => scatterNode(`fields/${seed}`, name, cells, W, recipe, extra)
  const patch = (col) => rect(col, 38, col + 4, 41)
  // One tuft per spot, so the layout shows.
  const rows = { plants: [plant('grass-short')], spacingX: 32, spacingY: 16, flip: false, ground: 'tall grass' }
  const pond = { x: px(25), y: px(45) }
  const blob = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * 2 * Math.PI
    return { x: Math.round(pond.x + px(3.3) * Math.cos(a)), y: Math.round(pond.y + px(2.1) * Math.sin(a) * (i % 2 ? 0.85 : 1)) }
  })
  return yard({
    things: [
      grow('meadow', 'Meadow', [...round(3, 39, 16, 46), ...rect(6, 47, 12, 47)], MEADOW_RECIPE),
      sign('meadow-field', 2, 38, 'Fields: Scatter', [
        'Nobody placed these tufts. This is one Scatter node: an area painted with the brush, and a recipe of what grows there, how often, how close and how big.',
        'Walk in: the grass hides your legs, bends away and swings back. Its ground is "tall grass", so On Terrain and encounters know it, and bits fly up at each step.',
      ]),
      grow('aligned', 'Aligned, all in sync', patch(22), { ...rows, layout: 'aligned', wind: { style: 'sync', strength: 0.22, speed: 0.5 } }),
      grow('shifted', 'Shifted, row by row', patch(28), { ...rows, layout: 'shifted', wind: { style: 'rows', strength: 0.22, speed: 0.5, delay: 0.25 } }),
      grow('random', 'Random, each on its own', patch(34), { ...rows, layout: 'random', wind: { style: 'random', strength: 0.22, speed: 0.5 } }),
      sign('layouts', 27, 42, 'Layouts and wind', [
        'The same tuft three times. Left: aligned, and all sway in sync. Middle: every second row shifted by half a step, and the wind goes from row to row. Right: random places, each swaying on its own.',
      ]),
      grow('flowers', 'Flower bed', [], { plants: [plant('flower-red', 8), plant('flower-blue', 8), plant('grass-short', 8)], spacingX: 20, spacingY: 12, contact: { cover: 0.1 } }, { shapes: [blob] }),
      sign('shape', 30, 46, 'A drawn area', ['The flowers grow inside a shape drawn with the Pen: an area need not follow the tiles.']),
      grow('wood', 'Pine wood', [...round(42, 39, 57, 44), ...rect(48, 45, 57, 47)], PINE_RECIPE),
      sign('wood', 43, 47, 'Trees', [
        'The same node with trees: far apart, the lower part of the trunk stands still, a box at the foot blocks, and each throws its own shadow. Another seed is another wood.',
      ]),
    ],
  })
}

// ── the map ─────────────────────────────────────────────────────────────────────────────────────

function valleyMap() {
  const yards = [gardenYard(), meadowYard(), cliffYard(), studioYard(), trailYard(), worksYard(), fieldsYard()]
  const all = (part) => yards.flatMap((y) => y[part])
  // the right edge is open where the village lies on it (its own trees close a part of that)
  const border = minus(outline(0, 0, W - 1, H - 1), rect(W - 1, 14, W - 1, 21))
  // the road: it runs on past the left edge, where only the editor shows it
  const road = [...rect(-8, 17, W + 1, 18), ...rect(19, 1, 20, H - 2), ...rect(39, 1, 40, H - 2), ...rect(1, 35, W - 2, 36)]
  const sketches = [...at(rect(-10, 4, -3, 11), T.water), ...at(rect(-8, 6, -5, 9), T.sand), ...at(rect(-7, 7, -6, 8), T.grass), ...at(rect(22, -7, 32, -3), T.stone), ...at(rect(23, -6, 31, -4), T.water)]
  return {
    name: 'Tile Valley',
    width: W,
    height: H,
    schemaVersion: 12,
    group: groupOf(MAP_ID),
    look: MAP_LOOK,
    nodes: [
      {
        id: idOf('ground'),
        type: 'group',
        name: 'Ground',
        children: [
          layer('base', 'sage grass', terrain('sagegrass', rect(-2, -2, W + 1, H + 1))),
          offsetLayer('sketches', 'sketches (off the map)', sketches),
          ...all('ground'),
          offsetLayer('road', 'road', terrain('cobblepath', road)),
          layer('hedge', 'hedge', at(border, { tilesetId: 'bush.png', x: 0, y: 0 })),
          layer('mats', 'mats', [[1, 17, T.mat]]),
        ],
      },
      ...all('above'),
      {
        id: idOf('stations'),
        type: 'group',
        name: 'Stations',
        children: [
          sign('welcome', 4, 19, 'Tile Valley', [
            'Six yards around one road. Above it: a garden, a meadow, cliffs. Below it: a studio for pictures and looks, trails, concrete works, and further down the fields. Each sign says how its corner is made.',
            'The road goes on into the Scene Village on the right: another map, with no warp between them.',
          ]),
          sign('canvas', 2, 19, 'Off the map', [
            'In the editor this map is a frame on an endless canvas. The road runs on past the left edge, with an island beside it, and a pond lies above the meadow. The game gets only what is inside the frame.',
            'Pick the map\'s top row in the Scene panel and take Move: the frame gets handles. Grow it over the island and export again, and the island is in the game.',
          ]),
          ...all('things'),
          wayOut(MAP_ID, 1, 17, [['setMoveSpeed', { target: 'player', speed: 150 }], ['setLookProfile', { profile: CLOCK_PROFILE, ms: 0, wait: false }]]),
        ],
      },
      collisionLayer('collision', [...border, ...all('solid')], W),
    ],
  }
}

writeOutputs([
  ...gardenFiles,
  ...meadowFiles,
  ...cliffFiles,
  [SETTINGS_FILE, settingsJson()],
  [path.join(PROJECT, 'scenes', `${FLOWER_SCENE}.json`), json(potScene)],
  levelOutput(MAP_ID, valleyMap()),
  groupsOutput(),
  hubOutput(),
])
