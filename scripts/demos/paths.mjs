#!/usr/bin/env node
// Builds the Half-Grid Trails demo (docs/tilesets.md "Cell size"): terrains of two cell sizes in one map.
//
//   * 32 px TileMaps: sage grass, a mud patch and a rock cliff (the tilesets of .claude/skills/autotiles);
//   * a 16 px TileMap ("trails", `cellSize: 16`) over them, painted with the 16 px terrain set of dirtpath16.png by the same
//     solver: trails one cell (half a tile) and two cells wide, a small square, stepping round the cliff;
//   * the same terrain on TileMaps of 32, 16 and 8 px cells side by side: a tile fills its layer's cell;
//   * signs, and a pad in the Pokécentre at (9, 8).
//
//   node scripts/demos/paths.mjs          writes them
//   node scripts/demos/paths.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/. Then `node scripts/export-maps.mjs --write --only demo-paths --force` (and
// `--only pokecentre --force`) and `npm run assets:sync` copy them to the game (`?map=demo-paths`).

import fs from 'node:fs'
import path from 'node:path'
import { cleanAutotileSets, paintAutotile } from '../../shared/autotile.ts'
import { cellsPerTile, storedCellSize } from '../../shared/cellKeys.ts'
import { PROJECT, T, demoKit, levelOutput, outline, padArea, pokecentreOutput, rect, withPokecentrePad, writeOutputs } from './kit.mjs'

const MAP_ID = 'demo-paths'
const PAD = { x: 9, y: 8 }
const ARRIVAL = { x: 15, y: 17 }
const W = 30
const H = 20
const kit = demoKit('paths-demo')
const { idOf, state, entity, sign, tileLayer, collisionLayer } = kit

const random = (() => {
  let a = 20261222
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
})()

/** A TileMap of `cellSize` px cells with the first terrain of a tileset painted on `list` (columns and rows of its own cells). */
function terrainLayer(seed, name, tileset, list, cellSize = 32) {
  const [set] = cleanAutotileSets(JSON.parse(fs.readFileSync(path.join(PROJECT, 'tilesets', 'Outside', `${tileset}.json`), 'utf8')).autotiles)
  const per = cellsPerTile({ cellSize })
  const cells = new Map()
  const writes = paintAutotile({ set, tilesetId: `${tileset}.png`, terrain: set.terrains[0].id, cells: list.map(([x, y]) => ({ x, y })), read: (x, y) => cells.get(`${x},${y}`), random })
  for (const w of writes) if (w.tile) cells.set(`${w.x},${w.y}`, w.tile)
  const kept = [...cells].map(([k, t]) => [...k.split(',').map(Number), t]).filter(([c, r]) => c >= 0 && r >= 0 && c < W * per && r < H * per)
  return tileLayer(seed, name, kept, W * per, { cellSize: storedCellSize(cellSize) })
}

/** The cells of a trail through corner points, `wide` cells across. */
function trail(points, wide = 1) {
  const out = []
  for (let i = 0; i + 1 < points.length; i++) {
    const [[c0, r0], [c1, r1]] = [points[i], points[i + 1]]
    out.push(...rect(Math.min(c0, c1), Math.min(r0, r1), Math.max(c0, c1) + wide - 1, Math.max(r0, r1) + wide - 1))
  }
  return out
}

// In 16 px cells: tile (c, r) is the cells (2c, 2r) to (2c + 1, 2r + 1).
const TRAILS = [
  ...trail([[30, 38], [30, 24], [12, 24], [12, 30]], 2), // the cart track from the entrance, to the mud
  ...rect(27, 21, 34, 27), // the square where they meet
  ...trail([[34, 24], [42, 24], [42, 21], [46, 21], [46, 19], [53, 19], [53, 5], [44, 5]]), // a footpath round the cliff
  ...trail([[30, 21], [30, 14], [25, 14], [25, 11], [20, 11], [20, 6], [8, 6], [8, 14], [14, 14], [14, 24]]), // and one to the west
  ...trail([[20, 6], [30, 6], [30, 3]]),
]
/** The same small ring, for the row of three sizes. */
const ring = (c, r) => outline(c, r, c + 3, r + 3)

function stations() {
  return [
    sign('welcome', 13, 17, 'Half-Grid Trails', [
      'The grass, the mud and the cliff are painted on TileMaps of 32 px cells. The trails are on a TileMap of 16 px cells: four to a tile, so a path can be half a tile wide.',
      'Pick 16 beside "Cell" in the top toolbar, then the terrain Dirt Path (Terrains tab), and paint. The editor makes a 16 px TileMap above the one you are on, or goes to the one that is there.',
    ]),
    sign('joins', 18, 10, 'Same joining', [
      'The trails are painted by the same terrain brush: each cell looks at its eight neighbours, on the 16 px grid instead of the 32 px one.',
    ]),
    sign('sizes', 19, 14, 'Three sizes', [
      'One terrain on TileMaps of 32, 16 and 8 px cells. A tile always fills its cell, so the same art draws at double, normal and half size.',
      'A TileMap has one cell size: Properties › TileMap › Cell size changes it.',
    ]),
    entity('way-out', 'Way out', 15, 19, {
      Area: padArea(),
      Event: { states: [state('way-out', 'Leave', [['onEnter', { who: 'player' }, ['warp', { map: 'pokecentre', x: PAD.x, y: PAD.y - 1, facing: 'up', fade: true }]]])] },
    }),
  ]
}

function pathsMap() {
  const border = outline(0, 0, W - 1, H - 1).filter(([c, r]) => !(c === 15 && r === H - 1))
  return {
    name: 'Half-Grid Trails',
    width: W,
    height: H,
    schemaVersion: 12,
    nodes: [
      {
        id: idOf('ground'),
        type: 'group',
        name: 'Ground',
        children: [
          terrainLayer('grass', 'grass', 'sagegrass', rect(-2, -2, W + 1, H + 1)),
          terrainLayer('mud', 'mud', 'mud', rect(3, 13, 9, 17)),
          terrainLayer('trails', 'trails (16 px)', 'dirtpath16', TRAILS, 16),
          terrainLayer('big', 'ring (32 px)', 'dirtpath16', ring(20, 14), 32),
          terrainLayer('normal', 'ring (16 px)', 'dirtpath16', ring(50, 28), 16),
          terrainLayer('small', 'ring (8 px)', 'dirtpath16', ring(110, 56), 8),
          terrainLayer('cliff', 'cliff', 'rockcliff', rect(17, 4, 24, 7)),
          tileLayer('stones', 'stones', border.map(([c, r]) => [c, r, T.stone]), W),
        ],
      },
      { id: idOf('stations'), type: 'group', name: 'Stations', children: stations() },
      collisionLayer('collision', border, W),
    ],
  }
}

writeOutputs([
  levelOutput(MAP_ID, pathsMap()),
  pokecentreOutput((map) => withPokecentrePad(map, kit, { name: 'To Half-Grid Trails', col: PAD.x, row: PAD.y, warp: { map: MAP_ID, x: ARRIVAL.x, y: ARRIVAL.y } })),
])
