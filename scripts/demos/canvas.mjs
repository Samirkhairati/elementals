#!/usr/bin/env node
// Builds the Canvas Lab (the level scene project/scenes/maps/demo-canvas.json): the infinite canvas of the editor (docs/scenes-and-maps-plan.md phase 3).
// The map's width x height is only its bounds, the part the game gets; painted tiles may lie anywhere around it.
//
//   1. Sketches: a TileMap whose cells are all past the bounds (an island on the left, a pond above). The editor draws and keeps
//      them; the export leaves them out, so the game never shows them.
//   2. Half out: a sand path that runs over the right edge. The game gets the part inside the frame.
//   3. Bounds: pick the map's top row in the Scene panel, take Move, and drag the handles of the frame to grow or shrink it by whole
//      tiles. Grow it left over the island and Export to Game: the island is in the game, and the rest of the map moved with it.
//   4. Reset zoom (the zoom bar's reset) fits everything, the sketches too; the minimap shows them around the frame.
//
//   node scripts/demos/canvas.mjs          writes the map
//   node scripts/demos/canvas.mjs --check  only says whether it is up to date
//
// Run it with no editor open on project/. Then `node scripts/export-maps.mjs --write --only demo-canvas --force` and
// `npm run assets:sync` copy it to the game (`?map=demo-canvas`). Its way out leads to the Pokécentre.

import path from 'node:path'
import { T, levelOutput, demoKit, json, outline, padArea, rect, writeOutputs } from './kit.mjs'

const MAP_ID = 'demo-canvas'
const W = 20
const H = 12
/** The map's first tile: offset keys are then map columns and rows (shared/sceneCells.ts `MAP_CELL_ANCHOR`). */
const MAP_ANCHOR = { x: 16, y: 32 }
const kit = demoKit('canvas-demo')
const { idOf, state, entity, sign, tileLayer, collisionLayer } = kit

/** A TileMap keyed by offsets from the map's first tile, so its cells can lie left of and above the map. */
function offsetLayer(seed, name, cells) {
  const data = {}
  for (const [col, row, t] of cells) data[`${col},${row}`] = t
  return { id: idOf(`layer/${seed}`), type: 'tile', name, data, cellAnchor: { ...MAP_ANCHOR } }
}

// the island left of the map and the pond above it: nothing of them is inside the bounds
const island = [...rect(-10, 2, -3, 9).map(([c, r]) => [c, r, T.water]), ...rect(-8, 4, -5, 7).map(([c, r]) => [c, r, T.sand]), ...rect(-7, 5, -6, 6).map(([c, r]) => [c, r, T.grass])]
const pond = [...rect(4, -6, 12, -2).map(([c, r]) => [c, r, T.water]), ...outline(4, -6, 12, -2).map(([c, r]) => [c, r, T.stone])]
// the path crosses the right edge (col 19 is the last one of the map)
const path_ = rect(12, 6, 27, 6).map(([c, r]) => [c, r, T.sand])

function stations() {
  return [
    sign('welcome', 9, 8, 'Canvas Lab', [
      'In the editor this map is a frame on an endless canvas. Its width and height are only its bounds: what the game gets.',
      'Tiles may be painted anywhere around the frame. The editor keeps and draws them; Export to Game leaves out what is outside.',
      'Pick the map\'s top row in the Scene panel and take Move: the frame gets handles. Drag one to grow or shrink that side by whole tiles.',
    ]),
    sign('island', 1, 5, 'Off the map', [
      'Left of here, past the edge, the editor shows an island; above the map, a pond. You do not see them: they are outside the bounds.',
      'Grow the bounds over them with the left or top handle and export again, and they are in the game. The rest of the map moves with it.',
    ]),
    sign('path', 17, 5, 'Half out', [
      'This path runs on past the right edge in the editor. The game gets the part inside the frame and stops at the edge.',
    ]),
    sign('reset', 4, 8, 'Seeing it all', [
      'The zoom bar\'s reset fits everything the map holds, the tiles outside the frame too, and the minimap shows them around it.',
    ]),
    entity('way-out', 'Way out', 9, 10, {
      Area: padArea(),
      Event: { states: [state('way-out', 'Leave', [['onEnter', { who: 'player' }, ['warp', { map: 'pokecentre', x: 5, y: 8, facing: 'up', fade: true }]]])] },
    }),
  ]
}

function canvasMap() {
  const border = outline(0, 0, W - 1, H - 1)
  return {
    name: 'Canvas Lab',
    width: W,
    height: H,
    schemaVersion: 12,
    nodes: [
      {
        id: idOf('ground'),
        type: 'group',
        name: 'Ground',
        children: [
          tileLayer('ground', 'ground', rect(0, 0, W - 1, H - 1).map(([c, r]) => [c, r, T.grass]), W),
          offsetLayer('sketches', 'sketches', [...island, ...pond]),
          offsetLayer('path', 'path', path_),
          tileLayer('mats', 'mats', [[9, 10, T.mat]], W),
          tileLayer('stones', 'stones', minusCells(border, [[19, 6]]).map(([c, r]) => [c, r, T.stone]), W),
        ],
      },
      { id: idOf('stations'), type: 'group', name: 'Stations', children: stations() },
      collisionLayer('collision', border, W),
    ],
  }
}

const minusCells = (cells, gone) => cells.filter(([c, r]) => !gone.some(([gc, gr]) => gc === c && gr === r))

writeOutputs([levelOutput(MAP_ID, canvasMap())])
