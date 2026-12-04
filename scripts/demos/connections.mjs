#!/usr/bin/env node
// Builds Connected Routes: three level scenes in one map group, `demo-routes` (docs/maps.md "Map groups and connections").
// Walk off an edge of one map and you are on the next one: no warp, no fade, the camera keeps going.
//
//   demo-town          20 x 14 at (0, 0): the hub. Its top and right edges are open where the other two maps touch it.
//   demo-route-north   12 x 10 at (4, -10): sits on the town's top edge (the whole of its own bottom edge touches it).
//                      Its On Map Enter (blocks off) shows a "!" over the player: the events of a map run on a crossing.
//   demo-route-east    16 x 24 at (20, 4): starts 4 rows down the town's right edge and goes on below it, so only part of
//                      the edge connects. Its first two rows have a tree line (stones on its collision): the town's edge
//                      is open there, but the neighbour's own collision stops you.
//
//   node scripts/demos/connections.mjs          writes the levels, the group in project/map-groups.json and the Pokécentre pad
//   node scripts/demos/connections.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/. Then `node scripts/export-maps.mjs --write --only <id> --force` for each map and
// `npm run assets:sync` copy them to the game (`?map=demo-town`); the Pokécentre pad at (11, 4) leads there.

import fs from 'node:fs'
import path from 'node:path'
import { PROJECT, T, demoKit, emote, levelOutput, json, minus, movement, outline, padArea, pokecentreOutput, rect, sprite, withPokecentrePad, writeOutputs, SOLID_BOX } from './kit.mjs'
import { normalizeMapGroups } from '../../shared/mapGroups.ts'

const GROUP = { id: 'demo-routes', name: 'Connected Routes' }
const TOWN = { id: 'demo-town', name: 'Connected Town', x: 0, y: 0, w: 20, h: 14 }
const NORTH = { id: 'demo-route-north', name: 'North Path', x: 4, y: -10, w: 12, h: 10 }
const EAST = { id: 'demo-route-east', name: 'Route East', x: 20, y: 4, w: 16, h: 24 }
/** The Pokécentre pad, and where it puts the player in the town. */
const PAD = { x: 11, y: 4 }
const ARRIVAL = { x: 3, y: 11 }

const kit = demoKit('connections-demo')
const { idOf, state, entity, sign, tileLayer, collisionLayer } = kit

/** A level of the group: ground, roads, decoration, the border (open where it connects), and what stands on it. */
function level(m, { roads = [], water = [], border, things }) {
  const ground = rect(0, 0, m.w - 1, m.h - 1).map(([c, r]) => [c, r, T.grass])
  return {
    name: m.name,
    width: m.w,
    height: m.h,
    schemaVersion: 12,
    group: { id: GROUP.id, x: m.x, y: m.y },
    nodes: [
      {
        id: idOf(`${m.id}/ground`),
        type: 'group',
        name: 'Ground',
        children: [
          tileLayer(`${m.id}/ground`, 'ground', ground, m.w),
          tileLayer(`${m.id}/roads`, 'roads', roads.map(([c, r]) => [c, r, T.sand]), m.w),
          tileLayer(`${m.id}/water`, 'water', water.map(([c, r]) => [c, r, T.water]), m.w),
          tileLayer(`${m.id}/stones`, 'stones', border.map(([c, r]) => [c, r, T.stone]), m.w),
        ],
      },
      { id: idOf(`${m.id}/things`), type: 'group', name: 'Entities', children: things },
      collisionLayer(`${m.id}/collision`, [...border, ...water], m.w),
    ],
  }
}

const cols = (c0, c1, r) => rect(c0, r, c1, r)
const rows = (c, r0, r1) => rect(c, r0, c, r1)

function town() {
  const m = TOWN
  // open: the top edge where the North Path touches (columns 5..14 of 4..15) and the right edge where Route East does
  // (rows 4..12; its own tree line blocks rows 4 and 5)
  const border = minus(outline(0, 0, m.w - 1, m.h - 1), [...cols(5, 14, 0), ...rows(m.w - 1, 4, 12)])
  const roads = [...rect(9, 0, 10, 8), ...rect(2, 8, m.w - 1, 9)]
  return level(m, {
    roads,
    water: rect(13, 2, 16, 4),
    border,
    things: [
      sign('town/welcome', 7, 10, 'Connected Routes', [
        'This town and the two routes beside it are one map group. Walk off the top or the right edge: you are on the next map, with no warp and no fade.',
        'In the editor, Map Groups lays the maps out. Where two maps of a group share an edge, they are connected along that stretch.',
      ]),
      sign('town/east', 17, 7, 'Route East', [
        'Route East starts 4 rows down this edge and goes on below the town, so only part of the edge connects.',
        'Its first rows are a tree line: the town is open there, but the route\'s own collision stops you. A crossing asks the next map.',
      ]),
      sign('town/north', 8, 2, 'North Path', [
        'The North Path lies on this edge. Its On Map Enter puts a "!" over you when you step onto it: the events of a map still run on a crossing.',
      ]),
      entity('town/way-out', 'Way out', 2, 12, {
        Area: padArea(),
        Event: { states: [state('town/way-out', 'Leave', [['onEnter', { who: 'player' }, ['warp', { map: 'pokecentre', x: PAD.x, y: PAD.y + 1, facing: 'down', fade: true }]]])] },
      }),
    ],
  })
}

function north() {
  const m = NORTH
  // its bottom edge is open over the town's (columns 1..10, the town's 5..14)
  const border = minus(outline(0, 0, m.w - 1, m.h - 1), cols(1, 10, m.h - 1))
  return level(m, {
    roads: rect(5, 3, 6, m.h - 1),
    water: rect(2, 2, 3, 4),
    border,
    things: [
      entity('north/arrive', 'Arrival', 9, 2, {
        Event: { states: [state('north/arrive', 'Hello', [['onMapEnter', { blocks: false }, emote('!', 'player', { wait: false })]])] },
      }),
      sign('north/sign', 8, 4, 'North Path', [
        'You walked in from the town: this map was loaded as you crossed, and its On Map Enter ran (the "!" over you).',
        'The town is still drawn below, as scenery. Its people pop back in when you walk down into it.',
      ]),
    ],
  })
}

function east() {
  const m = EAST
  // its left edge touches the town on rows 0..9 (the town's 4..13); rows 0 and 1 are a tree line, 9 is the town's corner
  const border = minus(outline(0, 0, m.w - 1, m.h - 1), rows(0, 2, 8))
  return level(m, {
    roads: [...rect(0, 4, 8, 5), ...rect(7, 4, 8, m.h - 2)],
    water: rect(10, 12, 13, 16),
    border,
    things: [
      sign('east/sign', 3, 3, 'Route East', [
        'This route is its own map. Its people only stand here while you are on it: from the town they are not drawn yet.',
      ]),
      entity('east/walker', 'Walker', 4, 10, {
        Sprite: sprite('characters/npc-blue'),
        Collider: SOLID_BOX,
        Area: padArea(),
        Movement: movement({ controller: 'wander', speed: 70, wanderRadius: 3, wanderInterval: 2500 }),
        Event: { states: [state('east/walker', 'Talk', [['onInteract', { face: true }, ['showText', { speaker: 'Walker', text: 'I never leave this route. Walk back to the town and you will see me pop out of sight.' }]]])] },
      }),
    ],
  })
}

/** project/map-groups.json with the demo's group (the others kept as they are). */
function groupsFile() {
  const file = path.join(PROJECT, 'map-groups.json')
  const current = normalizeMapGroups(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null)
  const groups = current.groups.some((g) => g.id === GROUP.id) ? current.groups.map((g) => (g.id === GROUP.id ? { ...GROUP } : g)) : [...current.groups, { ...GROUP }]
  return [file, json({ version: 1, groups })]
}

writeOutputs([
  levelOutput(TOWN.id, town()),
  levelOutput(NORTH.id, north()),
  levelOutput(EAST.id, east()),
  groupsFile(),
  pokecentreOutput((map) => withPokecentrePad(map, kit, { name: 'To Connected Routes', col: PAD.x, row: PAD.y, warp: { map: TOWN.id, x: ARRIVAL.x, y: ARRIVAL.y } })),
])
