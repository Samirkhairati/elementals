#!/usr/bin/env node
// Builds the Camera & Player demo (project/maps/demo-camera.json and the scenes it places, project/scenes/demo/{hut,flower-garden}):
// the bridge between maps and scenes and the Camera component (docs/scripting-v2-plan.md S1-S5). One station per piece:
//
//   1. Lookout: a rock with a Camera (zoom 0.5, not current); its step's On Enter is Camera Follow on the rock, On Exit Camera Reset.
//   2. Ranger: a patrolling NPC with a Camera of its own (zoom 2.5, limited to the box of its yard); the monitor's On Interact
//      follows it for a while and resets.
//   3. Zoom patch: an Area whose On Enter is Camera Zoom and On Exit Camera Reset.
//   4. Huts: two Instances of the scene demo/hut, whose TileMap and StaticBody keep their cells as offsets from the scene's origin.
//   5. Flower garden: the map scene demo/flower-garden (a scene file with `map`), exported as the game map `flower-garden` (the pad
//      goes there) and placed here as a room (its tiles, fence and gardener come along; its gate is switched off by an override).
//   6. Reflection: an Instance of the player scene (`player`) made to wander and talk by overrides and an added Area.
//   7. Play: a sign about the top toolbar's Play button and `?scene=<id>`.
//
//   node scripts/demos/camera.mjs          writes the map, the two scenes and the Pokécentre's pad
//   node scripts/demos/camera.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/. Then `node scripts/export-maps.mjs --write --only demo-camera --force` (and
// `--only flower-garden --force`, `--only pokecentre --force`) and `npm run assets:sync` copy them to the game. `?map=demo-camera`
// starts in the middle; the pad in the Pokécentre (1, 6) arrives at (18, 17).

import fs from 'node:fs'
import path from 'node:path'
import { sceneOfMap } from '../../shared/mapScene.ts'
import { demoKit, MAPS, PROJECT, T, SOLID_BOX, emote, json, movement, outline, padArea, rect, say, sprite, wait, withPokecentrePad, writeOutputs } from './kit.mjs'

const MAP_ID = 'demo-camera'
const W = 36
const H = 22
const ARRIVAL = { x: 18, y: 17 }
const PAD = { x: 1, y: 6 }
const SCENES = path.join(PROJECT, 'scenes')
const HUT = 'demo/hut'
const GARDEN = 'demo/flower-garden'
/** The game map the garden scene exports as (`mapSceneMapId`). */
const GARDEN_MAP = 'flower-garden'
const PLAYER_SCENE = 'player'
const kit = demoKit('camera-demo')
const { idOf, state, choiceState, entity, sign, tileLayer, collisionLayer } = kit

const camera = (props) => ({ current: false, offsetX: 0, offsetY: -24, zoom: 1, ownLag: false, lag: 0.08, limit: 'map', limitX: 0, limitY: 0, limitW: 0, limitH: 0, ...props })
const quiet = { who: 'player', blocks: false }

// ── 1. the lookout ──────────────────────────────────────────────────────────────────────────────

const LOOKOUT = idOf('lookout/rock')

function lookoutStation() {
  const rock = entity('lookout/rock', 'Lookout', 4, 4, { Sprite: sprite('objects/boulder'), Collider: SOLID_BOX, Camera: camera({ zoom: 0.5, offsetY: 160 }) })
  const step = entity('lookout/step', 'Lookout step', 4, 6, {
    Area: padArea(3, 1),
    Event: {
      states: [
        state('lookout/step', 'Look', [
          ['onEnter', quiet, ['cameraFollow', { target: { entity: LOOKOUT }, ms: 700, wait: false }]],
          ['onExit', quiet, ['cameraReset', { ms: 700, wait: false }]],
        ]),
      ],
    },
  })
  return [
    rock,
    step,
    sign('lookout', 2, 9, 'A Camera that is not current', [
      'The Lookout rock has a Camera component: zoom 0.5, offset 160 px down, Current off. Off, it waits: the game follows the player (or the first current Camera of the map).',
      'Stand on the step below it: its On Enter runs Camera Follow on the rock, which takes the rock\'s Camera with its zoom; On Exit runs Camera Reset.',
    ]),
  ]
}

// ── 2. the ranger and the monitor ───────────────────────────────────────────────────────────────

const RANGER = idOf('ranger/ranger')
const YARD = { c0: 9, r0: 1, c1: 16, r1: 8 }

function rangerStation() {
  const ranger = entity(
    'ranger/ranger',
    'Ranger',
    11,
    3,
    {
      Sprite: sprite('characters/npc-red', { facing: 'down' }),
      Collider: SOLID_BOX,
      Movement: movement({ controller: 'patrol', speed: 70, path: [{ x: 3, y: 0 }, { x: 3, y: 3 }, { x: 0, y: 3 }], pathMode: 'loop', pathWait: 500, duringEvents: true }),
      Camera: camera({ zoom: 2.5, limit: 'box', limitX: YARD.c0, limitY: YARD.r0, limitW: YARD.c1 - YARD.c0 + 1, limitH: YARD.r1 - YARD.r0 + 1 }),
    },
    { groups: ['npc'] },
  )
  const monitor = entity('ranger/monitor', 'Monitor', 13, 10, {
    Sprite: sprite('objects/item-ball'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: {
      states: [
        state('ranger/monitor', 'Watch', [
          [
            'onInteract',
            { face: false },
            say('The monitor shows what the ranger\'s camera sees.', 'Monitor'),
            ['cameraFollow', { target: { entity: RANGER }, ms: 800, wait: true }],
            wait(3500),
            ['cameraReset', { ms: 800, wait: true }],
          ],
        ]),
      ],
    },
  })
  return [
    ranger,
    monitor,
    sign('ranger', 15, 10, 'A Camera that travels', [
      'The Ranger patrols the yard with a Camera of his own: zoom 2.5, Limits: a box of tiles (the yard). Followed, the view stays inside that box.',
      'NPCs stand still while an event locks the player; his Movement has "Moves during events" on, so he keeps walking while the monitor shows him.',
      'The monitor: Camera Follow (the Ranger) -> Wait 3.5 s -> Camera Reset. A script does the same with this.game.camera.follow(node) and reset().',
    ]),
  ]
}

// ── 3. the zoom patch ───────────────────────────────────────────────────────────────────────────

function zoomStation() {
  const patch = entity('zoom/patch', 'Zoom patch', 20, 6, {
    Area: padArea(5, 3),
    Event: {
      states: [
        state('zoom/patch', 'Zoom', [
          ['onEnter', quiet, ['cameraZoom', { zoom: 2, ms: 600, wait: false }]],
          ['onExit', quiet, ['cameraReset', { ms: 600, wait: false }]],
        ]),
      ],
    },
  })
  return [
    patch,
    sign('zoom', 22, 9, 'Camera Zoom', [
      'Walk onto the sand: the patch\'s On Enter runs Camera Zoom (2x, 0.6 s, without waiting, so you keep walking); On Exit runs Camera Reset.',
      'Camera Pan looks at a tile and stays there. Each of these commands is also this.game.camera.panTo / zoomTo / reset in a script.',
    ]),
  ]
}

// ── 4. huts: tiles in a scene ───────────────────────────────────────────────────────────────────

const house = (x, y) => ({ tilesetId: 'house.png', x, y })
const HUT_TILES = rect(0, 0, 3, 2)
/** A house tile (tx, ty) of the 4 x 3 picture as an offset from the hut's origin: the tile left of the door, bottom row. */
const hutOffset = (tx, ty) => `${tx - 1},${ty - 2}`

function hutScene() {
  const id = (seed) => idOf(`hut/${seed}`)
  const tiles = {}
  const walls = {}
  for (const [tx, ty] of HUT_TILES) {
    tiles[hutOffset(tx, ty)] = house(tx, ty)
    walls[hutOffset(tx, ty)] = { tilesetId: '__collision__', x: 0, y: 0, group: id('walls/tiles') }
  }
  const door = kit.entity('hut/door', 'Door', 0, 0, {
    Area: padArea(),
    Event: {
      states: [
        state('hut/door', 'Knock', [
          [
            'onInteract',
            { face: false },
            say('Knock knock... nobody is home.', 'Door'),
            say('This hut is the scene demo/hut: a TileMap and a StaticBody whose cells are offsets from the scene\'s origin, and this door. Each Instance paints them where it stands.', 'Door'),
          ],
        ]),
      ],
    },
  })
  // the door stands on the tile right of the origin (the door of the picture), anchors relative to the scene's origin (0, 0)
  const at = { x: 32, y: 0 }
  const doorNode = { ...door, x: at.x, y: at.y, components: { ...door.components, Transform: { ...door.components.Transform, x: at.x, y: at.y } } }
  const root = {
    id: id('root'),
    type: 'group',
    name: 'Hut',
    x: 0,
    y: 0,
    children: [
      { id: id('tiles'), type: 'tile', name: 'Hut', data: tiles, cellAnchor: { x: 0, y: 0 }, children: [] },
      { id: id('walls'), type: 'collision', name: 'StaticBody', data: walls, cellAnchor: { x: 0, y: 0 }, children: [{ id: id('walls/tiles'), type: 'collisionTiles', name: 'Walls' }] },
      doorNode,
    ],
  }
  return { schemaVersion: 12, kind: 'node', root, description: 'A hut: tiles, walls and a door that travel together (Camera & Player demo)', icon: 'house' }
}

function hutStation() {
  const hut = (seed, name, col, row) => ({ id: idOf(seed), type: 'instance', name, scene: HUT, x: col * 32 + 16, y: (row + 1) * 32 })
  return [
    hut('hut/a', 'Hut', 26, 5),
    hut('hut/b', 'Hut 2', 31, 5),
    sign('huts', 29, 8, 'Tiles in scenes', [
      'Both huts are Instances of the scene demo/hut. A scene has no map, so its TileMap and StaticBody keep their cells as offsets from its origin ("col,row").',
      'Placed, an Instance paints them where it stands: move one in the editor and its tiles and walls go with it. Save Branch as Scene turns a map\'s tiles into offsets.',
    ]),
  ]
}

// ── 5. the flower garden: a map scene ───────────────────────────────────────────────────────────

const GW = 9
const GH = 6
const GATE = { x: 4, y: GH - 1 }
const GARDEN_AT = { x: 2, y: 14 }
const GARDEN_PAD = { x: 12, y: 16 }
const g = demoKit('camera-demo/garden')
const GARDEN_GATE = g.idOf('gate')

function gardenScene() {
  const fence = outline(0, 0, GW - 1, GH - 1).filter(([c, r]) => !(c === GATE.x && r === GATE.y))
  const flowers = [[2, 2], [6, 2], [2, 3], [6, 3], [3, 4], [5, 4]].map(([c, r], i) => g.entity(`flower/${i}`, 'Flower', c, r, { Sprite: sprite('objects/flower') }))
  const gardener = g.entity('gardener', 'Gardener', 4, 2, {
    Sprite: sprite('characters/npc-green', { facing: 'down' }),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: {
      states: [
        g.state('gardener', 'Talk', [
          [
            'onInteract',
            { face: true },
            emote('!'),
            say('Welcome to my garden! It is a map scene: project/scenes/demo/flower-garden.json, a scene file with "map" (its size and settings).', 'Gardener'),
            say('Opened in the editor it is a map; the export makes it the game map "flower-garden"; and placed into another map it is a room, without its terrain.', 'Gardener'),
          ],
        ]),
      ],
    },
  })
  const gate = g.entity('gate', 'Gate', GATE.x, GATE.y, {
    Area: padArea(),
    Event: { states: [g.state('gate', 'Leave', [['onEnter', { who: 'player' }, ['warp', { map: MAP_ID, x: GARDEN_PAD.x, y: GARDEN_PAD.y + 1, facing: 'down', fade: true }]]])] },
  })
  const map = {
    name: 'Flower Garden',
    width: GW,
    height: GH,
    schemaVersion: 12,
    nodes: [
      {
        id: g.idOf('ground'),
        type: 'group',
        name: 'Ground',
        children: [
          g.tileLayer('lawn', 'lawn', rect(0, 0, GW - 1, GH - 1).map(([c, r]) => [c, r, T.grass]), GW),
          g.tileLayer('fence', 'fence', fence.map(([c, r]) => [c, r, T.stone]), GW),
          g.tileLayer('gate', 'gate', [[GATE.x, GATE.y, T.mat]], GW),
        ],
      },
      { id: g.idOf('entities'), type: 'group', name: 'Entities', children: [...flowers, gardener, gate] },
      g.collisionLayer('fence', fence, GW),
    ],
  }
  return sceneOfMap(map, { description: 'A small garden: a map scene (Camera & Player demo)', icon: 'map' }, g.idOf('root'))
}

function gardenStation() {
  // The room copy keeps the gardener and the flowers; its gate would warp, so an override takes the gate's Event away.
  const room = {
    id: idOf('garden/room'),
    type: 'instance',
    name: 'Flower garden (room)',
    scene: GARDEN,
    x: GARDEN_AT.x * 32 + 16,
    y: (GARDEN_AT.y + 1) * 32,
    overrides: { [GARDEN_GATE]: { name: 'Gate (off in this copy)', components: { Event: null } } },
  }
  const pad = entity('garden/pad', 'To the Flower Garden', GARDEN_PAD.x, GARDEN_PAD.y, {
    Area: padArea(),
    Event: { states: [state('garden/pad', 'Teleport', [['onEnter', { who: 'player' }, ['warp', { map: GARDEN_MAP, x: GATE.x, y: GATE.y - 1, facing: 'up', fade: true }]]])] },
  })
  return [
    room,
    pad,
    sign('garden', 13, 18, 'Map scenes', [
      'The garden on the left is the map scene demo/flower-garden placed here as a room: its lawn, fence, flowers and gardener come along, its terrain would not.',
      'The pad beside this sign goes to the same scene played as its own map ("flower-garden"). In the editor: right-click a map > Save as Map Scene.',
      'In this copy the gate is switched off by an override (its Event removed), so walking through it does nothing here.',
    ]),
  ]
}

// ── 6. the reflection: an Instance of the player scene ──────────────────────────────────────────

function reflectionStation(playerScene) {
  const rootId = playerScene?.root?.id
  const reflection = {
    id: idOf('reflection'),
    type: 'instance',
    name: 'Your reflection',
    scene: PLAYER_SCENE,
    x: 26 * 32 + 16,
    y: 18 * 32,
  }
  if (rootId) {
    reflection.overrides = {
      [rootId]: {
        components: {
          Movement: movement({ controller: 'wander', speed: 60, wanderRadius: 2 }),
          Event: {
            states: [
              state('reflection', 'Talk', [
                ['onInteract', { face: true }, emote('?'), say('I am an Instance of the player scene (project/scenes/player.json), like you. Overrides made me wander; an added Area lets you talk to me.', 'Your reflection')],
              ]),
            ],
          },
        },
      },
    }
    const area = kit.entity('reflection/area-host', 'x', 0, 0, { Area: padArea() }).children.find((c) => c.type === 'area')
    reflection.added = { [rootId]: [{ ...area, id: idOf('reflection/area'), children: area.children.map((c) => ({ ...c, id: idOf('reflection/area-shape') })) }] }
  }
  return [
    reflection,
    sign('reflection', 23, 19, 'The player is a scene', [
      'Game Settings > Player scene picks the scene the player is made from (default: player, project/scenes/player.json). Edit that scene to change the player for every map.',
      'The node with the player controller (else the root) becomes the player; what it holds travels with it. A Camera there would be the player\'s own.',
    ]),
  ]
}

// ── 7. play ─────────────────────────────────────────────────────────────────────────────────────

function playStation() {
  return [
    sign('play', 31, 17, 'Play a scene', [
      'The editor\'s top toolbar has Play: on a map it exports the map and opens the game on it; on a scene it opens the game with ?scene=<id>.',
      'A scene plays in the middle of a blank 20 x 15 stage with you below it; a map scene plays on itself. The asset sync writes those play maps (data/scene-maps).',
    ]),
  ]
}

function middle() {
  return [
    sign('welcome', 16, 17, 'Camera & Player', [
      'Cameras are components: any node can carry one. The game follows the first current Camera of the map, else the player; Camera commands and scripts switch for a while.',
      'Maps and scenes meet here: huts with tiles, a garden that is a whole map, the player scene, and Play. Each station has a sign.',
    ]),
    entity('way-out', 'Way out', 18, 20, { Area: padArea(), Event: { states: [state('way-out', 'Leave', [['onEnter', { who: 'player' }, ['warp', { map: 'pokecentre', x: PAD.x + 1, y: PAD.y + 1, facing: 'down', fade: true }]]])] } }),
  ]
}

// ── the map ─────────────────────────────────────────────────────────────────────────────────────

function cameraMap(playerScene) {
  const border = outline(0, 0, W - 1, H - 1)
  const yard = outline(YARD.c0, YARD.r0, YARD.c1, YARD.r1)
  const paths = [...rect(1, 12, W - 2, 12), ...rect(18, 13, 18, 20), ...rect(1, 20, W - 2, 20), ...rect(3, 7, 5, 11), ...rect(20, 7, 20, 11), ...rect(27, 6, 27, 11), ...rect(32, 6, 32, 11), ...rect(12, 13, 12, 19)]
  const sand = [...rect(18, 4, 22, 6), ...paths]
  return {
    name: 'Camera & Player',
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
          tileLayer('sand', 'sand', sand.map(([c, r]) => [c, r, T.sand]), W),
          tileLayer('mats', 'mats', [[18, 20, T.mat], [GARDEN_PAD.x, GARDEN_PAD.y, T.mat], ...rect(3, 6, 5, 6).map(([c, r]) => [c, r, T.mat])], W),
          tileLayer('stones', 'stones', [...border, ...yard].map(([c, r]) => [c, r, T.stone]), W),
        ],
      },
      {
        id: idOf('stations'),
        type: 'group',
        name: 'Stations',
        children: [...middle(), ...lookoutStation(), ...rangerStation(), ...zoomStation(), ...hutStation(), ...gardenStation(), ...reflectionStation(playerScene), ...playStation()],
      },
      collisionLayer('collision', [...border, ...yard], W),
    ],
  }
}

// ── write ───────────────────────────────────────────────────────────────────────────────────────

const playerFile = path.join(SCENES, `${PLAYER_SCENE}.json`)
const playerScene = fs.existsSync(playerFile) ? JSON.parse(fs.readFileSync(playerFile, 'utf8')) : null
const outputs = [
  [path.join(MAPS, `${MAP_ID}.json`), json(cameraMap(playerScene))],
  [path.join(SCENES, `${HUT}.json`), json(hutScene())],
  [path.join(SCENES, `${GARDEN}.json`), json(gardenScene())],
]
const pokecentreFile = path.join(MAPS, 'pokecentre.json')
outputs.push([pokecentreFile, json(withPokecentrePad(JSON.parse(fs.readFileSync(pokecentreFile, 'utf8')), kit, { name: 'To the Camera & Player demo', col: PAD.x, row: PAD.y, warp: { map: MAP_ID, x: ARRIVAL.x, y: ARRIVAL.y } }))])
writeOutputs(outputs)
